import assert from 'node:assert/strict'
import test from 'node:test'
import { atmosphereModes, isAtmosphereMode } from '../src/core/contracts.ts'
import { sceneGrade, productionToneMapper } from '../src/engine/rendering/gradeProfiles.ts'

test('all four named looks are distinct, bounded and use one production display transform',()=>{
  assert.deepEqual(Object.keys(sceneGrade),atmosphereModes)
  assert.ok(['aces','agx'].includes(productionToneMapper))
  assert.equal(isAtmosphereMode('dawn'),false)
  const targets=Object.values(sceneGrade)
  assert.equal(new Set(targets.map(x=>JSON.stringify(x))).size,4)
  for(const mode of atmosphereModes){
    assert.equal(isAtmosphereMode(mode),true)
    const {exposure,contrast,midtone,vibrance,saturation,shade,white,highlight,shoulder,shadowLift}=sceneGrade[mode]
    assert.ok([exposure,contrast,midtone,saturation,...shade,...white,...highlight].every(x=>x>.65&&x<1.45))
    assert.ok([vibrance,shoulder,shadowLift].every(x=>x>=0&&x<.4))
  }
})
