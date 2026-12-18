import * as T from 'three'
import type { AtmosphereMode } from '../../core/contracts'
import { productionToneMapper, sceneGrade } from './gradeProfiles.ts'
import type { GradeProfile, ToneMapper } from './gradeProfiles.ts'

const curve=String.raw`
varying vec2 vGradeUV;
uniform sampler2D radianceBuffer;
uniform vec3 whiteBalance;
uniform vec3 shadeTint;
uniform vec3 highlightTint;
uniform vec4 gradeCurve;
uniform vec3 chromaCurve;
const vec3 LUMA=vec3(.2126,.7152,.0722);
vec3 tintWithoutExposure(vec3 rgb, vec3 tint){
  vec3 shifted=rgb*tint;
  return shifted*(dot(LUMA,rgb)/max(.0001,dot(LUMA,shifted)));
}
void main(){
  vec3 rgb=max(vec3(0.),texture2D(radianceBuffer,vGradeUV).rgb);
  rgb=tintWithoutExposure(rgb,whiteBalance);
  float y=dot(LUMA,rgb);
  float lows=1.-smoothstep(.035,.32,y);
  float mids=smoothstep(.035,.27,y)*(1.-smoothstep(.36,1.35,y));
  float brights=smoothstep(.36,1.46,y);
  vec3 balance=mix(vec3(1.),shadeTint,lows)*mix(vec3(1.),highlightTint,brights);
  rgb=tintWithoutExposure(rgb,balance);
  float raised=y+gradeCurve.y*lows*(1.-exp(-8.*y));
  raised*=mix(1.,gradeCurve.z,mids);
  raised=mix(raised,pow(max(.0001,raised)/.18,gradeCurve.x)*.18,mids);
  float shoulder=max(0.,raised-.87);
  raised-=shoulder*(1.-1./(1.+gradeCurve.w*shoulder));
  rgb*=raised/max(.0001,y);
  vec3 gray=vec3(dot(LUMA,rgb));
  float hi=max(max(rgb.r,rgb.g),rgb.b);
  float lo=min(min(rgb.r,rgb.g),rgb.b);
  float chroma=(hi-lo)/max(.0001,hi);
  float coolHue=smoothstep(.0,.16,(min(rgb.g,rgb.b)-rgb.r)/max(.04,hi));
  float leaves=smoothstep(.02,.29,(rgb.g-max(rgb.r,rgb.b))/max(.04,hi));
  float vibrance=chromaCurve.x*(1.-chroma)*(.48+.50*coolHue+.36*leaves)*(.74+.26*mids);
  rgb=max(vec3(0.),gray+(rgb-gray)*(chromaCurve.y+vibrance));
  gl_FragColor=vec4(rgb,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Renders exactly once into the low-res linear buffer, then composes in display space. */
export class SceneGrade {
  readonly #target:T.WebGLRenderTarget|undefined
  readonly #scene=new T.Scene()
  readonly #camera=new T.Camera()
  readonly #triangle=new T.BufferGeometry()
  readonly #material:T.ShaderMaterial
  #desired:GradeProfile=sceneGrade.twilight
  #initialized=false
  #mapper:ToneMapper=productionToneMapper
  #width=1
  #height=1
  #exposure=1.12
  readonly #white=new T.Vector3(1,1,1)
  readonly #shade=new T.Vector3(1,1,1)
  readonly #highlight=new T.Vector3(1,1,1)
  readonly #goal=new T.Vector3()
  readonly #curve=new T.Vector4()
  readonly #chroma=new T.Vector3()

  readonly renderer:T.WebGLRenderer

  constructor(renderer:T.WebGLRenderer){
    this.renderer=renderer
    if(renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')){
      this.#target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,
        colorSpace:T.LinearSRGBColorSpace,depthBuffer:true,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter,
        generateMipmaps:false})
      this.#target.texture.name='Cinematic grade / linear HDR pixel raster'
    }
    this.#triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    this.#material=new T.ShaderMaterial({
      vertexShader:'varying vec2 vGradeUV; void main(){vGradeUV=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:curve,
      uniforms:{radianceBuffer:{value:this.#target?.texture??null},whiteBalance:{value:this.#white},shadeTint:{value:this.#shade},
        highlightTint:{value:this.#highlight},gradeCurve:{value:this.#curve},chromaCurve:{value:this.#chroma}},
      depthTest:false,depthWrite:false,toneMapped:true,transparent:false,
    })
    const surface=new T.Mesh(this.#triangle,this.#material)
    surface.frustumCulled=false
    this.#scene.add(surface)
    this.setMapper(this.#mapper)
  }

  setMapper(mode:ToneMapper):void {
    this.#mapper=mode
    this.renderer.toneMapping=mode==='agx'?T.AgXToneMapping:T.ACESFilmicToneMapping
  }

  setMode(mode:AtmosphereMode):void {
    this.#desired=sceneGrade[mode]
    if(!this.#initialized){this.update(9);this.#initialized=true}
  }

  update(dt:number):void {
    const a=1-Math.exp(-Math.max(0,dt)*2.42), v=this.#desired
    this.#exposure+=(v.exposure-this.#exposure)*a
    this.renderer.toneMappingExposure=this.#exposure
    this.#white.lerp(this.#goal.set(...v.white),a)
    this.#shade.lerp(this.#goal.set(...v.shade),a)
    this.#highlight.lerp(this.#goal.set(...v.highlight),a)
    const c=this.#curve
    c.set(c.x+(v.contrast-c.x)*a,c.y+(v.shadowLift-c.y)*a,c.z+(v.midtone-c.z)*a,c.w+(v.shoulder-c.w)*a)
    const k=this.#chroma
    k.set(k.x+(v.vibrance-k.x)*a,k.y+(v.saturation-k.y)*a,0)
  }

  resize(width:number,height:number):void {
    if(this.#width===width&&this.#height===height)return
    this.#width=width;this.#height=height
    this.#target?.setSize(width,height)
  }

  draw(scene:T.Scene,camera:T.Camera):{calls:number;triangles:number}{
    const target=this.#target,r=this.renderer
    if(!target){r.render(scene,camera);return {calls:r.info.render.calls,triangles:r.info.render.triangles}}
    r.setRenderTarget(target)
    try{r.render(scene,camera)}
    finally{r.setRenderTarget(null)}
    const calls=r.info.render.calls,triangles=r.info.render.triangles
    r.render(this.#scene,this.#camera)
    return {calls:calls+r.info.render.calls,triangles:triangles+r.info.render.triangles}
  }

  diagnostics(){
    return {mapper:this.#mapper,gradePasses:this.#target?1:0,
      gradeColorBytes:this.#target?this.#width*this.#height*8:0}
  }

  dispose():void {this.#target?.dispose();this.#material.dispose();this.#triangle.dispose()}
}
