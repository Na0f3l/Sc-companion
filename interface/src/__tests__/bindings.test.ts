// Tests des fichiers de touches : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionsOf, assign, boundOf, bySlot, detectSides, parseLayout, profileName, renameProfile, setDouble, unassign, writeLayout, type Catalog } from '../bindings.ts'

const XML = [
  '<ActionMaps version="1" optionsVersion="2" rebindVersion="2" profileName="Test">',
  ' <CustomisationUIHeader label="Test" description="" image="">',
  '  <devices>',
  '   <joystick instance="1"/>',
  '   <joystick instance="2"/>',
  '  </devices>',
  ' </CustomisationUIHeader>',
  ' <options type="joystick" instance="1" Product=" VKBsim Gladiator EVO R    {0200231D-0000-0000-0000-504944564944}">',
  '  <flight_move_yaw invert="1"/>',
  ' </options>',
  ' <options type="joystick" instance="2" Product=" VKBsim Gladiator EVO L    {0201231D-0000-0000-0000-504944564944}"/>',
  ' <modifiers />',
  ' <actionmap name="ship">',
  '  <action name="brake">',
  '   <rebind input="js1_button3"/>',
  '  </action>',
  '  <action name="limiter">',
  '   <rebind input="kb1_ralt+l"/>',
  '   <rebind input="js2_button15"/>',
  '  </action>',
  '  <action name="unlock">',
  '   <rebind input="js1_button4" multiTap="2"/>',
  '  </action>',
  '  <action name="off">',
  '   <rebind input="js2_ "/>',
  '  </action>',
  '  <action name="v_new_thing">',
  '   <rebind input="js2_hat1_up"/>',
  '  </action>',
  ' </actionmap>',
  '</ActionMaps>',
  '',
].join('\r\n')

const catalog: Catalog = {
  gameVersion: 'test',
  maps: [
    { n: 'ship', l: 'Ship', a: [{ n: 'brake', l: 'Brake' }, { n: 'limiter', l: 'Limiter' }, { n: 'unlock', l: 'Unlock' }, { n: 'off', l: 'Off', j: 'button9' }, { n: 'fire', l: 'Fire', j: 'button1' }, { n: 'pin', l: 'Pin', k: 'long' }] },
    { n: 'foot', l: 'Foot', a: [{ n: 'jump', l: 'Jump' }] },
  ],
}
const at = (l: ReturnType<typeof parseLayout>, n: string, map = 'ship') => boundOf(l, map, catalog.maps.find((m) => m.n === map)!.a.find((a) => a.n === n)!)

test('a file that is not modified is written back byte for byte', () => {
  assert.equal(writeLayout(parseLayout(XML)), XML)
  assert.equal(writeLayout(parseLayout(XML.replaceAll('\r\n', '\n'))), XML.replaceAll('\r\n', '\n'))
})

test('renaming the profile changes its two names and nothing else', () => {
  const l = parseLayout(XML)
  const out = writeLayout(renameProfile(l, ' Né$w "1" '))
  assert.equal(out, XML.replace('profileName="Test"', 'profileName="Né_w _1_"').replace('label="Test"', 'label="Né_w _1_"'))
  assert.equal(profileName(parseLayout(out)), 'Né_w _1_')
  assert.equal(renameProfile(l, 'Test'), l)
  assert.equal(renameProfile(l, '  '), l)
})

test('files that are not fully understood are refused', () => {
  assert.throws(() => parseLayout('<html></html>'), /not a Star Citizen/)
  assert.throws(() => parseLayout('<ActionMaps><ActionProfiles version="1"></ActionProfiles></ActionMaps>'), /actionmaps\.xml/)
  assert.throws(() => parseLayout(XML.replace('  <action name="off">', '  <!-- note -->\r\n  <action name="off">')), /does not understand/)
  assert.throws(() => parseLayout(XML.slice(0, -20)), /incomplete/)
})

test('profile name and sides come from the file', () => {
  const l = parseLayout(XML)
  assert.equal(profileName(l), 'Test')
  assert.deepEqual(detectSides(l), { L: 2, R: 1 })
  assert.deepEqual(detectSides(parseLayout(XML.replace('EVO R ', 'EVO X ').replace('EVO L ', 'EVO R '))), { L: 1, R: 2 })
  assert.deepEqual(detectSides(parseLayout(XML.replaceAll('EVO', 'Z').replace(/Z [LR]/g, 'Z'))), { L: 2, R: 1 })
})

test('bindings in force: file, game default, cleared, double tap', () => {
  const l = parseLayout(XML)
  assert.equal(at(l, 'limiter')!.input, 'button15')
  assert.equal(at(l, 'limiter')!.js, 2)
  assert.equal(at(l, 'unlock')!.press, 'double')
  assert.equal(at(l, 'off'), null) // retirée dans le fichier, malgré la touche par défaut
  assert.deepEqual([at(l, 'fire')!.js, at(l, 'fire')!.input, at(l, 'fire')!.isDefault], [1, 'button1', true])
  assert.equal(at(l, 'pin'), null)
  assert.deepEqual(bySlot(catalog, l, ['ship']).get('2:hat1_up')!.map((b) => b.label), ['New thing'])
  assert.equal(actionsOf(catalog, l, ['ship', 'foot', 'nope']).length, 2)
})

test('assign moves the action, keeps the keyboard and the double tap', () => {
  const l = parseLayout(XML)
  const a = assign(l, 'ship', 'limiter', 1, 'button20')
  assert.match(writeLayout(a), /<rebind input="kb1_ralt\+l"\/>\r\n {3}<rebind input="js1_button20"\/>/)
  assert.equal(writeLayout(l), XML) // l'original ne bouge pas (annulation)
  assert.match(writeLayout(assign(l, 'ship', 'unlock', 2, 'button5')), /input="js2_button5" multiTap="2"/)
  const b = assign(l, 'foot', 'jump', 2, 'button1')
  assert.equal(at(b, 'jump', 'foot')!.input, 'button1')
  assert.equal(writeLayout(parseLayout(writeLayout(b))), writeLayout(b))
})

test('unassign also removes a game default', () => {
  const l = unassign(parseLayout(XML), 'ship', 'fire')
  assert.equal(at(l, 'fire'), null)
  assert.match(writeLayout(l), /<action name="fire">\r\n {3}<rebind input="js1_ "\/>/)
  assert.match(writeLayout(unassign(l, 'ship', 'limiter')), /kb1_ralt\+l"\/>\r\n {3}<rebind input="js2_ "\/>/)
})

test('double tap on and off', () => {
  const l = parseLayout(XML)
  const on = setDouble(l, at(l, 'fire')!, true)
  assert.equal(at(on, 'fire')!.press, 'double')
  assert.match(writeLayout(setDouble(l, at(l, 'unlock')!, false)), /<rebind input="js1_button4"\/>/)
})

test('a file without any binding can be filled', () => {
  const l = parseLayout('<ActionMaps version="1" profileName="x">\n <modifiers />\n</ActionMaps>\n')
  const out = writeLayout(assign(l, 'foot', 'jump', 1, 'button2'))
  assert.equal(out, '<ActionMaps version="1" profileName="x">\n <modifiers />\n <actionmap name="foot">\n  <action name="jump">\n   <rebind input="js1_button2"/>\n  </action>\n </actionmap>\n</ActionMaps>\n')
})
