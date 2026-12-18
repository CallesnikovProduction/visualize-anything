/** Height-dependent extinction for the existing fog shader, not a volumetric pass. */
export function layeredFog(elevation: string): string {
  return `
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float airDepth=max(0.,vFogDepth);
        float farField=smoothstep(19.,65.,airDepth);
        float lowerAir=1.-smoothstep(-7.,22.,${elevation});
        float extinction=fogDensity*airDepth*(.93+farField*(.14+.16*lowerAir));
        float hazeBlend=1.-exp(-extinction*extinction);
      #else
        float hazeBlend=smoothstep(fogNear,fogFar,vFogDepth);
      #endif
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,hazeBlend);
    #endif
  `;
}
