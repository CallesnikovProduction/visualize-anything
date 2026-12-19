/** Authored side masonry, stepped receiving floor and its quiet ambient contact. */
export function dressHologramStage(host:HTMLElement):void {
  const projection=host.querySelector('.agent-projector')
  const plane=projection?.querySelector<SVGSVGElement>('svg.agent-plane')
  if(!projection||!plane)throw new Error('Missing hologram stage')
  projection.classList.add('carved-hologram-stage')
  // Static internal markup, with no text, selectors or user-supplied values.
  plane.innerHTML=`
    <defs>
      <linearGradient id="artifact-chamber" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="#101820"/><stop offset=".69" stop-color="#222b32"/><stop offset="1" stop-color="#172123"/>
      </linearGradient>
      <radialGradient id="artifact-receiver" cx=".50" cy=".57" r=".55" gradientUnits="objectBoundingBox">
        <stop stop-color="var(--agent-light)" stop-opacity=".30"/><stop offset=".57" stop-color="var(--agent-glow)" stop-opacity=".15"/><stop offset="1" stop-color="var(--agent-glow)" stop-opacity="0"/>
      </radialGradient>
      <pattern id="artifact-wall-pixels" width="17" height="14" patternUnits="userSpaceOnUse">
        <path d="M1 1h5v2H1zm8 7h3v2H9zm6 3h2v1h-2z" fill="#758788" opacity=".17"/>
      </pattern>
    </defs>
    <path d="M0 0h360v260H0z" fill="url(#artifact-chamber)"/>
    <path d="M26 0h23v10h24v7h214v-7h23V0h25v172l-25 43H48l-22-45z" fill="#1e282b"/>
    <path d="M0 0h55v9h19v10h212V9h18V0h56v260H0zm89 22v8H72v16H59v18H47v86h11v18h234v-17h11V64h-11V47h-12V31h-18v-9z" fill="#111920" fill-rule="evenodd"/>
    <path d="M48 51h9v91h-8v22H35v-19h-7V68h11V55h9zM313 51h9v18h10v76h-7v19h-14v-22h-8V72h10z" fill="#354039"/>
    <path d="M37 73h7v24h-8zm1 41h7v15h-7zm275-43h8v27h-7zm0 42h7v17h-7z" fill="#596251"/>
    <path d="M38 81h3v8h-3zm278 0h3v8h-3z" fill="#d2a267" opacity=".76"/>
    <path d="M64 161h231l44 46v53H20v-54z" fill="#333b35"/>
    <path d="M62 181h238l31 33v46H29v-42z" fill="#263135"/>
    <path d="M102 164h153l40 96h-229z" fill="#384443"/>
    <path d="M104 162h152v5H104zm-18 25h188v3H86zm-21 27h231v3H65zm-35 33h301v4H30z" fill="#131e21" opacity=".71"/>
    <path d="M111 166H63v21H39v18H10m239-39h47v21h26v18h26M78 212h28v18h-63m239-18h-29v18h64" fill="none" stroke="#667363" stroke-width="1.5" opacity=".66"/>
    <path d="M29 33h52v15H65v10H49v87H31zm301 0h-52v15h16v10h16v87h19zM0 184h360v76H0z" fill="url(#artifact-wall-pixels)"/>
    <path d="M94 208h170l26 13v13l-48 18H117l-46-17v-13z" fill="#131a1c" opacity=".79"/>
    <path d="M82 220h13v-9h29v-8h104v8h33v9h16v17h-44v10H125v-10H82z" fill="url(#artifact-receiver)"/>
    <path d="M93 227h13v-5h23v-5h25m112 10h-13v-5h-23v-5h-25" fill="none" stroke="var(--agent-light)" stroke-width="1" opacity=".33"/>
    <path d="M19 97h12m-12 9h6m-6 10h8m301-19h12m-6 9h6m-8 10h8M119 150h12m98 0h12" fill="none" stroke="#71827c" opacity=".55"/>
    <path d="M41 245h38v3H41zm240 0h39v3h-39zM15 176h11v3H15zm318 0h11v3h-11z" fill="#a38d69" opacity=".69"/>
  `
}
