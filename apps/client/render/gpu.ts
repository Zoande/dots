import type { Atlas } from '../../../packages/world/atlas';
import { landscape } from './mesh';
import { paint, rgb, water, type Surface } from './scene';
const header = `
struct Uniforms { matrix:mat4x4f, light:vec4f, right:vec4f, up:vec4f }
@group(0) @binding(0) var<uniform> u:Uniforms;
struct Out { @builtin(position) pos:vec4f,@location(0) color:vec3f,@location(1) uv:vec2f }
`;
const land =
  header +
  `
@group(0) @binding(1) var<storage, read> colors:array<vec4f>;
@vertex fn vs(@location(0) pos:vec3f,@location(1) shade:f32,@location(2) id:f32)->Out{
 var o:Out;o.pos=u.matrix*vec4f(pos,1);o.color=colors[u32(id)].rgb*shade*u.light.rgb;o.uv=vec2f(0);return o;
}
@fragment fn fs(i:Out)->@location(0) vec4f{return vec4f(i.color,1);}`;
const spheres =
  header +
  `
@vertex fn vs(@builtin(vertex_index) n:u32,@location(0) pos:vec3f,@location(1) color:vec3f)->Out{
 let uv=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[n%6u];
 var o:Out;
 if(n<6u){
   o.pos=u.matrix*vec4f(pos+vec3f((uv.x+.28)*u.light.w,-.84,(uv.y+.2)*u.light.w*.72),1);
   o.uv=uv;o.color=vec3f(-1);return o;
 }
 o.pos=u.matrix*vec4f(pos+u.light.w*(u.right.xyz*uv.x+u.up.xyz*uv.y),1);
 o.color=color;o.uv=uv;return o;
}
@fragment fn fs(i:Out)->@location(0) vec4f{
 let r=dot(i.uv,i.uv);if(r>1){discard;} if(i.color.r<0.){return vec4f(.09,.13,.14,(1.-r)*.35);} let normal=vec3f(i.uv,sqrt(1-r));
 let sun=max(0.,dot(normal,normalize(vec3f(-.5,.75,.7))));
 return vec4f(i.color*(.48+sun*.66)*u.light.rgb+vec3f(.22)*pow(sun,12.),1);
}`;
export async function makeGPU(
  canvas: HTMLCanvasElement,
  atlas: Atlas,
  onLost: () => void,
): Promise<Surface> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw Error('No WebGPU adapter');
  const device = await adapter.requestDevice(),
    ctx = canvas.getContext('webgpu')!,
    format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  let closed = false;
  void device.lost.then(() => {
    if (!closed) onLost();
  });
  const buffer = (size: number, usage: number) =>
    device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  const mesh = landscape(atlas),
    terrain = buffer(mesh.byteLength, GPUBufferUsage.VERTEX);
  device.queue.writeBuffer(terrain, 0, mesh);
  const uniform = buffer(112, GPUBufferUsage.UNIFORM),
    colors = buffer(2048 * 16, GPUBufferUsage.STORAGE);
  async function pipeline(code: string, layout: GPUVertexBufferLayout) {
    const module = device.createShaderModule({ code });
    return device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs', buffers: [layout] },
      fragment: {
        module,
        entryPoint: 'fs',
        targets: [
          {
            format,
            blend:
              code === spheres
                ? {
                    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                  }
                : undefined,
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal' },
    });
  }
  const ground = await pipeline(land, {
    arrayStride: 20,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32' },
      { shaderLocation: 2, offset: 16, format: 'float32' },
    ],
  });
  const dots = await pipeline(spheres, {
    arrayStride: 24,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
    ],
  });
  const group = (p: GPURenderPipeline, buf: GPUBuffer[]) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: buf.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  const landGroup = group(ground, [uniform, colors]),
    dotGroup = group(dots, [uniform]);
  const tint = new Map<string, number[]>();
  let staging = new Float32Array(0);
  let lastPalette = -1;
  let depth: GPUTexture | undefined,
    instances = buffer(24, GPUBufferUsage.VERTEX);
  return {
    draw(f) {
      if (depth?.width !== canvas.width || depth?.height !== canvas.height) {
        depth?.destroy();
        depth = device.createTexture({
          size: [canvas.width, canvas.height],
          format: 'depth24plus',
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      }
      const m = f.camera.view,
        day = f.day,
        data = new Float32Array(28);
      data.set(f.camera.viewProjection);
      data.set(
        [
          0.49 + 0.51 * day,
          0.61 + 0.39 * day,
          0.73 + 0.27 * day,
          Math.max(1.15, (f.camera.distance / f.height) * 0.65),
        ],
        16,
      );
      data.set([m[0], m[4], m[8], 0, m[1], m[5], m[9], 0], 20);
      device.queue.writeBuffer(uniform, 0, data);
      if (lastPalette !== f.revision) {
        const palette = new Float32Array(2048 * 4);
        for (const p of atlas.world.provinces) palette.set(paint(p, f.state), p.id * 4);
        palette.set([0.92, 0.86, 0.69, 1], 2047 * 4);
        device.queue.writeBuffer(colors, 0, palette);
        lastPalette = f.revision;
      }
      if (staging.length < f.state.troops.length * 6)
        staging = new Float32Array(f.state.troops.length * 8);
      let used = 0;
      const vp = f.camera.viewProjection;
      for (const t of f.state.troops) {
        const [x, z] = t.p,
          y = atlas.height(t.p) + 1.2,
          w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (
          w <= 0 ||
          Math.abs(vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) > w * 1.02 ||
          Math.abs(vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) > w * 1.02
        )
          continue;
        if (!tint.has(t.color)) tint.set(t.color, rgb(t.color));
        staging[used++] = x;
        staging[used++] = y;
        staging[used++] = z;
        staging.set(tint.get(t.color)!, used);
        used += 3;
      }
      if (used * 4 > instances.size) {
        instances.destroy();
        instances = buffer(used * 8, GPUBufferUsage.VERTEX);
      }
      if (used) device.queue.writeBuffer(instances, 0, staging, 0, used);
      const encoder = device.createCommandEncoder(),
        [r, g, b] = water(day);
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r, g, b, a: 1 },
          },
        ],
        depthStencilAttachment: {
          view: depth!.createView(),
          depthLoadOp: 'clear',
          depthClearValue: 1,
          depthStoreOp: 'discard',
        },
      });
      pass.setPipeline(ground);
      pass.setBindGroup(0, landGroup);
      pass.setVertexBuffer(0, terrain);
      pass.draw(mesh.length / 5);
      if (used) {
        pass.setPipeline(dots);
        pass.setBindGroup(0, dotGroup);
        pass.setVertexBuffer(0, instances);
        pass.draw(12, used / 6);
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    dispose() {
      closed = true;
      device.destroy();
    },
  };
}
