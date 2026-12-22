// Données figées du mode démo : de quoi afficher chaque écran sans le jeu (ni même le service).
// Tirées de captures réelles (Hornet F7A Mk II en vol, personnage à pied), sans identifiants ni solde réels.
// Tout est nominal pour ne déclencher aucune alerte.
import type { Value } from './telemetry'

export type DemoView = 'ship' | 'foot'

const NOM = 'ANNUNCIATOR_STATE_NOMINAL'

// Commun aux deux écrans : jeu lancé (mémoire), univers persistant, constantes du personnage
const COMMON: Record<string, Value> = {
  'game.mode': 'pu',
  'sc.private_mb': 18432,
  'sc.delta5_mb': 12,
  'sc.slope15': 2,
  'sc.slope30': 1,
  'sc.leak': 'ok',
  'sys.commit_gb': 31.4,
  'sys.commit_limit_gb': 72,
  'sys.commit_pct': 44,
  'sys.ram_total_gb': 32,
  'sys.ram_avail_gb': 9.6,
  'sys.cpu_pct': 38,
  'sys.gpu_pct': 92,
  'sys.gpu_temp': 67,
  'sys.vram_used_gb': 9.8,
  'actor.vitals.health.current': 100,
  'actor.vitals.health.max': 100,
  'actor.vitals.oxygen.current': 1,
  'actor.vitals.oxygen.max': 1,
  'actor.vitals.hunger.current': 81.4,
  'actor.vitals.hunger.max': 100,
  'actor.vitals.thirst.current': 51,
  'actor.vitals.thirst.max': 100,
  'actor.vitals.body_temperature.current': 36.5,
  'actor.vitals.body_temperature.max': 100,
  'actor.vitals.gravity': 1,
  'actor.vitals.pressure': 1,
  'actor.state.uec_balance': '1250000',
  'actor.environment.external_temperature': 21,
  'actor.environment.breathable_atmosphere': true,
  // 5.0+ : performances (option Debug Info) et contrat suivi, valeurs vues en capture le 2026-12-19
  'game.debug.fps': 54.2,
  'game.debug.frame_time_ms': 18.4,
  'game.debug.main_thread_ms': 17.8,
  'game.debug.render_thread_ms': 6.1,
  'game.debug.gpu_ms': 9.6,
  'game.debug.vram.used_mb': 9756,
  'game.debug.vram.budget_mb': 15227,
  'game.debug.network.ping_ms': 28,
  'game.debug.network.bits_per_second_in': 1205714,
  'game.debug.network.bits_per_second_out': 92107,
  'game.debug.server.fps': 16.9,
  'game.debug.server.min_frame_time_ms': 54.6,
  'game.debug.server.max_frame_time_ms': 63.8,
  'game.debug.shard_id': 'pub_euw1b_13459838_090',
  'actor.state.tracked_contract.revision': 2,
  'actor.state.tracked_contract.details.title': 'Claim #52729: Aegis Vanguard Sentinel Salvage Rights',
  'actor.state.tracked_contract.details.giver_name': 'Adagio Holdings',
  'actor.state.tracked_contract.details.current_objective.text': 'Salvage the Aegis Vanguard Sentinel',
  'actor.state.tracked_contract.details.objectives_completed': 1,
  'actor.state.tracked_contract.details.objectives_total': 2,
}

const SHIP: Record<string, Value> = {
  'actor.vitals.heart_rate': 84,
  'actor.state.locomotion': 'ACTOR_LOCOMOTION_STATE_SEATED',
  'actor.state.crew_role': 'ACTOR_CREW_ROLE_PILOT',
  'vehicle.state.class_name': 'ANVL_Hornet_F7A_Mk2',
  // 5.0+ : saut quantique en cours, coque, boucliers par face
  'vehicle.state.quantum_travel.state': 'QUANTUM_TRAVEL_STATE_TRAVELING',
  'vehicle.state.quantum_travel.spool_ratio': 1,
  'vehicle.state.quantum_travel.calibration_ratio': 1,
  'vehicle.state.quantum_travel.eta_seconds': 14.2,
  'vehicle.state.quantum_travel.remaining_distance_m': 580709000,
  'vehicle.state.health': 0.86,
  'vehicle.state.shields.level': 0.72,
  'vehicle.state.shields.faces.0': 0.64,
  'vehicle.state.shields.faces.1': 0.8,
  'vehicle.state.shields.faces.2': 0.41,
  'vehicle.state.shields.faces.3': 0.18,
  'vehicle.state.type': 'VEHICLE_TYPE_SPACESHIP',
  'vehicle.state.annunciators.pwr': NOM,
  'vehicle.state.annunciators.wpn': NOM,
  'vehicle.state.annunciators.thr': NOM,
  'vehicle.state.annunciators.shld': 'ANNUNCIATOR_STATE_OFF',
  'vehicle.state.annunciators.cool': 'ANNUNCIATOR_STATE_OFF',
  'vehicle.state.annunciators.qdrv': NOM,
  'vehicle.state.annunciators.radr': NOM,
  'vehicle.state.annunciators.prox': NOM,
  'vehicle.state.annunciators.hit': NOM,
  'vehicle.state.annunciators.misl': NOM,
  'vehicle.state.flight.state.gear': 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED',
  'vehicle.state.flight.state.vtol': 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED',
  'vehicle.state.flight.settings.ifcs_esp.enabled': true,
  'vehicle.state.flight.settings.ifcs_esp.active': true,
  'vehicle.state.flight.settings.ifcs_gravity_compensation.enabled': true,
  'vehicle.state.flight.settings.ifcs_gravity_compensation.active': true,
  'vehicle.state.flight.settings.ifcs_proximity_assist.enabled': true,
  'vehicle.state.flight.settings.ifcs_proximity_assist_landing.enabled': true,
  'vehicle.state.flight.settings.ifcs_stability.enabled': true,
  'vehicle.state.flight.settings.ifcs_stability.active': true,
  'vehicle.state.flight.settings.ifcs_core.enabled': true,
  'vehicle.state.flight.settings.ifcs_core.active': true,
  'vehicle.state.flight.settings.ifcs_command_behaviour.enabled': true,
  'vehicle.state.flight.settings.ifcs_command_behaviour.active': true,
  // en vol atmosphérique, à basse altitude : cap / altitude radar / VSI / impact affichés
  'vehicle.state.flight.instruments.speed': 187.4,
  'vehicle.state.flight.instruments.hydrogen_fuel': 1,
  'vehicle.state.flight.instruments.g_meter.current': 2.4,
  'vehicle.state.flight.instruments.g_meter.max': 16.06,
  'vehicle.state.flight.instruments.boost.reserves': 0.72,
  'vehicle.state.flight.instruments.radar_altitude': 160, // impact dans ~26 s : affiché, sous le seuil d'alerte (10 s)
  'vehicle.state.flight.instruments.vertical_speed_indicator': -6.2,
  'vehicle.state.flight.instruments.atmospheric_density': 1.2,
  'vehicle.state.flight.instruments.heading': 174.06,
  'vehicle.state.power.powerplants': true,
  'vehicle.state.power.engines': true,
  'vehicle.state.power.weapons': true,
  'vehicle.state.power.coolers': true,
  'vehicle.state.power.sensors': true,
  'vehicle.state.power.shield_generators': true,
  'vehicle.state.power.shield_emitters': true,
  'weapons.settings.precision_lines': true,
  'weapons.settings.gimbals_locked': true,
  'weapons.countermeasures.0.type': 'COUNTERMEASURE_TYPE_DECOY',
  'weapons.countermeasures.0.amount': 96,
  'weapons.countermeasures.1.type': 'COUNTERMEASURE_TYPE_NOISE',
  'weapons.countermeasures.1.amount': 10,
}
// 6 canons (2 S4 + 4 S3), suffixe numérique fictif (le jeu y met l'identifiant de l'objet)
;['S4', 'S4', 'S3', 'S3', 'S3_CleanAir', 'S3_CleanAir'].forEach((size, i) => {
  const p = `weapons.weapons.${i}.`
  SHIP[p + 'name'] = `BEHR_LaserCannon_${size}_10000000${i}`
  SHIP[p + 'is_powered'] = true
  SHIP[p + 'ready_to_fire'] = true
  SHIP[p + 'contained_in_preset'] = true
})

const FOOT: Record<string, Value> = {
  'actor.vitals.heart_rate': 72,
  'actor.state.locomotion': 'ACTOR_LOCOMOTION_STATE_ON_FOOT',
  'injury.left_arm': 3, // une blessure mineure, pour montrer le panneau Injuries
}

// Repères sous la courbe RAM (un de chaque picto), datés par rapport à l'ouverture de la démo
const demoEvents = (): string => {
  const ago = (s: number) => Date.now() - s * 1000
  return JSON.stringify([
    [ago(270), 'exit', 'Left controls: Arrow'],
    [ago(250), 'info', 'Left armistice zone'],
    [ago(200), 'board', 'Took controls: Hornet F7A Mk2'],
    [ago(175), 'note', 'Contract accepted: Protect Vital Asset'],
    [ago(150), 'info', 'Quantum travel'],
    [ago(120), 'success', 'Contract complete: Protect Vital Asset'],
    [ago(105), 'failure', 'Contract failed: Reclusive Bounty'],
    [ago(90), 'kill', 'Destroyed Vanguard Sentinel'],
    [ago(70), 'downed', 'Incapacitated'],
    [ago(55), 'revived', 'Revived'],
    [ago(40), 'death', 'You died'],
  ])
}

export const demoData = (view: DemoView): Record<string, Value> => ({
  ...COMMON,
  'log.events': demoEvents(),
  ...(view === 'ship' ? SHIP : FOOT),
})
