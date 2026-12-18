import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MinimapNavigation } from '../src/minimap/MinimapNavigation.ts'
import { defaultMapPreferences, sanitizeMinimapPreferences } from '../src/minimap/MinimapPreferences.ts'
import { buildMinimapModel } from '../src/minimap/MinimapModel.ts'
import { worldLayout, plazaSections } from '../src/world/layout.ts'
import { cityInformationAnchor } from '../src/interaction/SpatialInteraction.ts'

const table=worldLayout.landmarks.find(mark=>mark.id==='city-table')
const model=buildMinimapModel(worldLayout,plazaSections,[cityInformationAnchor(table)])
const player=(feet=[0,0,10.7],yaw=0,pitch=0)=>({feet,eye:[feet[0],feet[1]+1.65,feet[2]],yaw,pitch,grounded:true,crouched:false,verticalVelocity:0})
const navigation=()=>new MinimapNavigation(model,defaultMapPreferences)

test('settings are bounded and admit an explicit empty category filter', ()=>{
  assert.deepEqual(sanitizeMinimapPreferences(null),defaultMapPreferences)
  const recovered=sanitizeMinimapPreferences({enabled:false,size:'unknown',zoom:90,opacity:-1,orientation:'bad',categories:['bad'],labels:false,autoCenter:0})
  assert.deepEqual(recovered,{...defaultMapPreferences,enabled:false,labels:false,zoom:3.6,opacity:.42,categories:[]})
})

test('navigation tracks actual position and yaw; pitch-only frames do not redraw the map',()=>{
  const map=navigation()
  const a=map.frame(player(),true)
  assert.strictEqual(map.frame(player(undefined,0,.6),true),a)
  const b=map.frame(player([-5,0,3],Math.PI/2),true)
  assert.deepEqual(b.center,[-5,3])
  assert.equal(b.player.yaw,Math.PI/2)
  map.setPreferences({enabled:false})
  assert.equal(map.frame(player(),true).presentation,'hidden')
  map.open('full')
  assert.equal(map.frame(player(),false).presentation,'full')
})

test('full view fits world center independently of player follow, panning and recentering',()=>{
  const map=navigation()
  map.frame(player(),true)
  map.open('full')
  const full=map.frame(player(),false)
  assert.deepEqual(full.center,[(model.bounds.minX+model.bounds.maxX)/2,(model.bounds.minZ+model.bounds.maxZ)/2])
  assert.equal(map.pan([2,3]).autoCenter,true)
  assert.deepEqual(map.frame(player(),true).center,[2,3])
  map.recenter()
  assert.deepEqual(map.frame(player(),true).center,[0,10.7])
  map.close()
  assert.deepEqual(map.frame(player([-4,0,6]),true).center,[-4,6])
  map.open('compact')
  assert.equal(map.pan([2,3]).autoCenter,false)
  assert.deepEqual(map.frame(player(),true).center,[2,3])
})

test('only real supported surfaces allow a user waypoint; filter changes target visibility',()=>{
  const map=navigation()
  map.open('full')
  map.select(table.id)
  assert.equal(map.frame(player(),false).target?.id,table.id)
  map.place([1500,-200])
  assert.match(map.notice,/За пределами/)
  assert.equal(map.frame(player(),false).target?.id,table.id)
  map.place([0,10])
  const frame=map.frame(player(),false)
  assert.equal(frame.target?.id,'user-waypoint')
  assert.deepEqual(frame.target?.position,[0,0,10])
  map.toggleFilter('target')
  assert.equal(map.frame(player(),false).target,undefined)
  map.toggleFilter('target')
  assert.equal(map.frame(player(),false).target?.id,'user-waypoint')
  map.clearTarget()
  assert.equal(map.frame(player(),false).target,undefined)
})
