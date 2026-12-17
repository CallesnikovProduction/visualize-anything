import assert from 'node:assert/strict'
import test from 'node:test'
import { MeshStandardMaterial, NearestFilter, NearestMipmapLinearFilter, NoColorSpace } from 'three'
import { pixelMaterial, writeSurfaceTexels } from '../src/world/art/pixelSurfaces.ts'

test('modular masks have bounded palettes, authored cracks, and stable texels per metre', () => {
  const kinds=['stone','loam','bark','foliage','fungus','cliff']
  const signatures=new Set()
  for(const kind of kinds){
    const {bytes,size,texelsPerMeter}=writeSurfaceTexels(kind)
    assert.deepEqual(bytes,writeSurfaceTexels(kind).bytes)
    assert.equal(size,64)
    assert.equal(bytes.length,64*64*4)
    assert.ok(texelsPerMeter>=17&&texelsPerMeter<=33)
    const albedo=new Set()
    for(let i=0;i<bytes.length;i+=4){albedo.add(bytes[i]);assert.equal(bytes[i+3],255)}
    assert.ok(albedo.size>=4&&albedo.size<=9,kind)
    signatures.add(Buffer.from(bytes).toString('base64'))
  }
  assert.equal(signatures.size,kinds.length)
  assert.equal(writeSurfaceTexels('stone').texelsPerMeter,29)
})

test('mesh coordinates drive StandardMaterial texels, mips and roughness without ambient light baking', () => {
  const rock = pixelMaterial('stone')
  assert.ok(rock instanceof MeshStandardMaterial)
  const texture = rock.userData.pixelSurfaceTexture
  assert.equal(texture.colorSpace,NoColorSpace)
  assert.equal(texture.magFilter,NearestFilter)
  assert.equal(texture.minFilter,NearestMipmapLinearFilter)
  assert.equal(texture.generateMipmaps,true)
  const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <map_fragment>\n#include <roughnessmap_fragment>'}
  rock.onBeforeCompile(shader,null)
  assert.equal(shader.uniforms.surMask.value,texture)
  assert.equal(shader.uniforms.surFrequency.value,29/64)
  assert.match(shader.vertexShader,/modelMatrix\*surfacePoint/)
  assert.match(shader.vertexShader,/USE_INSTANCING/)
  assert.match(shader.fragmentShader,/textureGrad/)
  assert.match(shader.fragmentShader,/roughnessFactor/)
  assert.doesNotMatch(shader.fragmentShader,/gl_FragCoord/)
  rock.dispose()
  texture.dispose()
})
