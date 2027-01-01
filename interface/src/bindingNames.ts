// Noms courts des actions, pour tenir dans les cases du plan (16 caractères environ sur les manches, 13 sur une touche du clavier). Le nom complet du jeu
// reste affiché au survol et dans la liste des actions. Une action absente d'ici est abrégée par shortName().
const SHORT: Record<string, string> = {
  // pilotage
  v_afterburner: 'Boost', v_space_brake: 'Brakes', v_strafe_up: 'Strafe up', v_strafe_down: 'Strafe down', v_strafe_left: 'Strafe left', v_strafe_right: 'Strafe right',
  v_strafe_vertical: 'Strafe ↑ ↓', v_strafe_lateral: 'Strafe ← →', v_strafe_longitudinal: 'Throttle',
  v_ifcs_throttle_swap_mode: 'Cruise ctrl', v_ifcs_vector_decoupling_toggle: 'Cpl / Dcpl', v_ifcs_speed_limiter_abs: 'Speed limiter', v_ifcs_speed_limiter_toggle: 'Limiter',
  v_ifcs_speed_limiter_increment: 'Limiter +', v_ifcs_speed_limiter_decrement: 'Limiter −', v_accel_range_increment: 'Accel. limit +', v_accel_range_decrement: 'Accel. limit −',
  v_ifcs_toggle_esp: 'ESP', v_ifcs_toggle_gforce_safety: 'G-safe', v_ifcs_gravity_compensation_toggle: 'Gravity cmp', v_toggle_landing_system: 'Landing gear', v_autoland: 'Autoland',
  v_vtol_toggle: 'VTOL', v_transform_cycle: 'Cycle config', v_atc_request: 'Call station', v_toggle_docking_request: 'Docking', v_master_mode_cycle: 'Master mode',
  v_toggle_jump_request: 'Jump request', v_toggle_qdrive_engagement: 'Quantum jump',
  // poste, vues, lumières
  v_eject: 'Eject', v_emergency_exit: 'Emerg. exit', v_open_all_doors: 'Open doors', v_close_all_doors: 'Close doors', v_operator_mode_cycle_forward: 'Next mode', v_operator_mode_cycle_back: 'Previous mode',
  v_toggle_missile_mode: 'Missile mode', v_toggle_guns_mode: 'Guns mode', v_toggle_mining_mode: 'Mining mode', v_toggle_salvage_mode: 'Salvage mode', v_toggle_scan_mode: 'Scan mode', v_toggle_quantum_mode: 'Quantum mode',
  v_enter_remote_turret_1: 'Remote turret 1', v_enter_remote_turret_2: 'Remote turret 2', v_enter_remote_turret_3: 'Remote turret 3', v_lights: 'Headlights', v_light_amplification_toggle: 'Light amp.',
  v_view_look_behind: 'Look behind', v_view_cycle_fwd: 'Change view', v_view_yaw: 'Look ← →', v_view_pitch: 'Look ↑ ↓',
  // MFD
  v_mfd_interact_cycle_forwards_short: 'MFD next', v_mfd_interact_cycle_backwards_short: 'MFD prev.', v_mfd_movement_up_long: 'MFD up', v_mfd_movement_right_long: 'MFD right', v_mfd_movement_down_long: 'MFD down', v_mfd_movement_left_long: 'MFD left',
  // cibles, radar
  v_target_under_reticle: 'Lock target', v_target_unlock: 'Unlock tgt', v_target_pin_selected: 'Pin target', v_target_pin_selected_hold: 'Pin target',
  v_target_cycle_in_view_fwd: 'Cycle in view', v_target_cycle_in_view_back: 'Cycle in view −', v_target_cycle_attacker_reset: 'Near. attacker', v_target_cycle_attacker_fwd: 'Cycle attack.', v_target_cycle_attacker_back: 'Cycle attack. −',
  v_target_cycle_hostile_reset: 'Near. hostile', v_target_cycle_hostile_fwd: 'Cycle hostiles', v_target_cycle_hostile_back: 'Cycle hostiles −', v_target_cycle_friendly_reset: 'Near. friendly', v_target_cycle_friendly_fwd: 'Cycle friendly', v_target_cycle_friendly_back: 'Cycle friendly −',
  v_target_cycle_subitem_fwd: 'Subtarget', v_target_cycle_subitem_back: 'Subtarget −', v_target_cycle_subitem_reset: 'Main target', v_target_cycle_all_fwd: 'Cycle all', v_target_cycle_all_back: 'Cycle all −',
  v_invoke_ping: 'Ping', v_scanning_trigger_scan: 'Scan', v_inc_scan_focus_level: 'Scan angle +', v_dec_scan_focus_level: 'Scan angle −',
  // armes, missiles, défense
  v_weapon_preset_attack: 'Fire', v_weapon_preset_next: 'Weapons +', v_weapon_preset_prev: 'Weapons −', v_weapon_preset_emp: 'EMP', v_weapon_preset_qid_jammer: 'QT jammer', v_weapon_preset_qid_pulse: 'QT snare', v_weapon_aim_type_set_pip_aiming: 'PIP aiming',
  v_weapon_gimbals_state_toggle: 'Gimbal lock', v_weapon_staggered_fire_toggle: 'Staggered', v_ads_toggle: 'Zoom (ADS)', v_ads_hold: 'Zoom (ADS)', v_ads_stable_max_zoom_hold: 'Max zoom',
  v_weapon_toggle_launch_missile: 'Launch missile', v_weapon_cycle_missile_fwd: 'Cycle missiles', v_weapon_increase_max_missiles: 'Missiles +', v_weapon_decrease_max_missiles: 'Missiles −', v_weapon_launch_missile_cinematic: 'Missile camera',
  v_weapon_bombing_toggle_desired_impact_point: 'Bomb aim', v_weapon_bombing_hud_range_increase: 'Bomb range +', v_weapon_bombing_hud_range_decrease: 'Bomb range −',
  v_weapon_countermeasure_decoy_launch: 'Decoy', v_weapon_countermeasure_decoy_launch_panic: 'Decoy panic', v_weapon_countermeasure_decoy_burst_increase: 'Decoy +', v_weapon_countermeasure_decoy_burst_decrease: 'Decoy −', v_weapon_countermeasure_noise_launch: 'Noise',
  // énergie
  v_power_toggle: 'Power', v_power_toggle_thrusters: 'Engines', v_power_toggle_shields: 'Shields', v_power_toggle_weapons: 'Weapons',
  v_engineering_assignment_engine_increase: 'Engines +', v_engineering_assignment_engine_decrease: 'Engines −', v_engineering_assignment_engine_max: 'Engines max', v_engineering_assignment_engine_min: 'Engines min',
  v_engineering_assignment_shields_increase: 'Shields +', v_engineering_assignment_shields_decrease: 'Shields −', v_engineering_assignment_shields_max: 'Shields max', v_engineering_assignment_shields_min: 'Shields min',
  v_engineering_assignment_weapons_increase: 'Weapons +', v_engineering_assignment_weapons_decrease: 'Weapons −', v_engineering_assignment_weapons_max: 'Weapons max', v_engineering_assignment_weapons_min: 'Weap. min', v_engineering_assignment_reset: 'Reset power',
  // minage, salvage, rayon tracteur
  v_toggle_mining_laser_fire: 'Mining laser', v_toggle_mining_laser_type: 'Switch laser', v_mining_throttle: 'Laser power', v_increase_mining_throttle: 'Laser power +', v_decrease_mining_throttle: 'Laser power −',
  v_mining_use_consumable1: 'Module 1', v_mining_use_consumable2: 'Module 2', v_mining_use_consumable3: 'Module 3', v_jettison_volatile_cargo: 'Jettison',
  v_salvage_toggle_fire_focused: 'Fire focused', v_salvage_toggle_fire_left: 'Fire left', v_salvage_toggle_fire_right: 'Fire right', v_salvage_toggle_fire_fracture: 'Fracture', v_salvage_toggle_fire_disintegrate: 'Disintegrate',
  v_salvage_cycle_modifiers_left: 'Left modifier', v_salvage_cycle_modifiers_right: 'Right modifier', v_salvage_increase_beam_spacing: 'Beam spacing +', v_salvage_decrease_beam_spacing: 'Beam spacing −', v_salvage_toggle_gimbal_mode: 'Gimbal mode',
  tractor_beam_vehicle_increase_distance: 'Tractor +', tractor_beam_vehicle_decrease_distance: 'Tractor −', tractor_beam_increase_distance: 'Tractor +', tractor_beam_decrease_distance: 'Tractor −',
  // tourelle
  turret_recenter: 'Recenter', turret_gyromode: 'Gyro mode', turret_limiter_abs: 'Turret speed', turret_limiter_toggle: 'Limiter on/off', turret_esp_toggle: 'ESP',
  // au sol, EVA, à pied
  v_yaw_left: 'Turn left', v_yaw_right: 'Turn right', v_yaw: 'Yaw', v_move: 'Drive', eva_view_pitch: 'Look ↑ ↓', eva_view_yaw: 'Look ← →', eva_roll: 'Roll', eva_strafe_vertical: 'Strafe ↑ ↓', eva_strafe_lateral: 'Strafe ← →', eva_strafe_longitudinal: 'Forward / back', gp_movey: 'Walk', gp_movex: 'Side step',
  // surtout au clavier et à la souris
  v_cycle_industrial_mode: 'Industry mode', v_toggle_refuel_mode: 'Refuel mode', v_toggle_all_portlocks: 'Lock ports', v_flightready: 'Flight ready', v_self_destruct: 'Self destruct',
  v_view_yaw_mouse: 'Look ← →', v_view_pitch_mouse: 'Look ↑ ↓', v_yaw_mouse: 'Yaw', v_pitch_mouse: 'Pitch', v_ads_cycle_tracking: 'Zoom tracking', v_look_ahead_enable: 'Look ahead',
  v_strafe_trim_reset_long: 'Release trim', v_strafe_trim_reset_short: 'Release trim', v_lock_rotation: 'Lock rotation', v_atc_loading_area_request: 'Cargo load', v_master_mode_cycle_long: 'Master mode', v_ifcs_reset_gmeter_max: 'Reset G max',
  v_auto_targeting_toggle_long: 'Auto target', v_target_cycle_in_view_reset: 'Under reticle', v_target_cycle_all_reset: 'Nearest', v_target_remove_all_pins: 'Unpin all',
  v_target_toggle_lock_index_1: 'Lock pin 1', v_target_toggle_lock_index_2: 'Lock pin 2', v_target_toggle_lock_index_3: 'Lock pin 3', v_target_toggle_pin_index_1: 'Set pin 1', v_target_toggle_pin_index_2: 'Set pin 2', v_target_toggle_pin_index_3: 'Set pin 3',
  v_weapon_aim_type_cycle: 'Aim mode', v_weapon_cycle_missile_back: 'Missile type −', v_weapon_reset_max_missiles: 'Missiles 0', v_power_throttle_min: 'Power min', v_power_throttle_max: 'Power max', v_power_throttle_up: 'Power +', v_power_throttle_down: 'Power −', v_dock_toggle_view: 'Docking cam', visor_wipe: 'Wipe visor',
  v_shield_raise_level_forward: 'Shield front', v_shield_raise_level_back: 'Shield back', v_shield_raise_level_left: 'Shield left', v_shield_raise_level_right: 'Shield right', v_shield_raise_level_up: 'Shield top', v_shield_raise_level_down: 'Shield bottom', v_shield_reset_level: 'Shields reset',
  v_salvage_reset_gimbal: 'Gimbal reset', v_salvage_beam_spacing_rel: 'Beam spacing', v_salvage_toggle_beam_spacing_axis: 'Beam axis', v_salvage_cycle_modifiers_focused: 'Cycle modifier', v_salvage_focus_all_heads: 'Focus all', v_salvage_focus_left: 'Focus left', v_salvage_focus_right: 'Focus right', v_salvage_focus_fracture: 'Focus frac.', v_salvage_focus_disintegrate: 'Focus disint.',
  turret_toggle_mouse_mode: 'Mouse mode', turret_mouse_mode_cycle: 'Mouse modes', turret_remote_exit: 'Exit turret', turret_limiter_rel: 'Turret speed', turret_change_position: 'Change seat', turret_remote_cycle_next: 'Next turret', turret_remote_cycle_prev: 'Prev. turret', turret_yaw_mouse: 'Yaw', turret_pitch_mouse: 'Pitch',
  jump_hold: 'Thrusters', jump_release: 'Thrusters off', attack1: 'Fire', attackSecondary: 'Tool 2nd fire', melee_AttackLightLeft: 'Punch left', melee_AttackLightRight: 'Punch right', melee_AttackHeavyLeft: 'Heavy left', melee_AttackHeavyRight: 'Heavy right', melee_AttackSyringeStab: 'Inject other',
  throw_overhand: 'Throw', throw_underhand: 'Throw low', interact_with_scope: 'Use scope', toggle_lowered: 'Stance', select_primary_pit: 'Primary', select_secondary_pit: 'Secondary', reloadSecondary: 'Reload 2nd', ammoRepool: 'Repool', customize: 'Customize', weapon_auxiliary_action: 'Underbarrel', weapon_change_firemode: 'Fire mode',
  weapon_zeroing_decrease: 'Zeroing −', weapon_zeroing_increase: 'Zeroing +', fixed_speed_increment: 'Walk speed +', fixed_speed_decrement: 'Walk speed −', toggleEquipHelmet: 'Helmet', thirdperson: 'Third person', free_thirdperson_camera: 'Free camera', consume: 'Consume', port_modification_select: 'Modify port',
  eva_view_yaw_mouse: 'Look ← →', eva_view_pitch_mouse: 'Look ↑ ↓', eva_strafe_back: 'Backward', zgt_launch: 'Launch', zgt_detach: 'Detach', v_mgv_switch_brake_on_idle: 'Auto brake',
  hmd_toggle: 'VR on/off', hmd_recenter: 'VR recenter', hmd_theater_mode_toggle: 'VR theater', headtrack_enabled: 'Head track', headtrack_recenter_device: 'Recenter head', foip_pushtotalk_proximity: 'Push to talk', foip_viewownplayer: 'Selfie cam', foip_recalibrate: 'FOIP recal.', foip_cyclechannel: 'Voice channel',
  pc_interaction_mode: 'Interact', pc_zoom_in: 'Zoom in', pc_zoom_out: 'Zoom out', pc_personal_thought: 'Thoughts', pc_camera_orbit: 'Orbit camera', pc_pit_looting_toggle_weapon_attachments: 'Attachments', pc_pit_miningmode_actions: 'Mining menu', pc_qs_weapons_pit_primary: 'Weapon wheel', pc_qs_weapons_pit_secondary: 'Weapon wheel', pc_qs_weapons_pit_sidearm: 'Weapon wheel', pc_qs_grenades: 'Throwables', pc_qs_consumables: 'Consumables',
  view_enable_camview_mode: 'Camera ctrl', view_switch_to_alternative: 'Camera ctrl 2', view_reset_saved: 'Clear saved view', view_move_target_X_pos: 'X +', view_move_target_X_neg: 'X −', view_move_target_Y_pos: 'Y +', view_move_target_Y_neg: 'Y −', view_move_target_Z_pos: 'Z +', view_move_target_Z_neg: 'Z −', view_restore_defaults: 'Reset view',
  flashui_backspace: 'Menu back', cycle_chat_lobby: 'Chat lobby', focus_on_chat_textinput: 'Chat', spectate_rotateyaw_mouse: 'Camera yaw', spectate_rotatepitch_mouse: 'Camera pitch', spectate_toggle_lock_target: 'Camera lock',
  select_melee: 'Melee', holster: 'Holster', moveback: 'Backward',
  // divers
  foip_pushtotalk: 'Push to talk', notification_accept: 'Accept', notification_decline: 'Decline',
}

export function shortName(action: string, label: string): string {
  return (
    SHORT[action] ??
    label
      .replace(/\s*\([^)]*\)\s*$/, '') // « (Tap) », « (Short Press) »
      .replace(/^Spectator Camera /, 'Camera ')
      .replace(/^(.*?)\s*-?\s*\bIncrease\b(.*)$/, '$1$2 +')
      .replace(/^(.*?)\s*-?\s*\bDecrease\b(.*)$/, '$1$2 −')
      .replace(/^Flashui /, 'Menu ')
      .replace(/^(Toggle|Activate|Set) /, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
}
