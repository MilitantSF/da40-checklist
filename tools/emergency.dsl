# Emergency / abnormal procedures (DA40-180 Emergency Procedures pp.5-7 of 8, plus Immediate Action cards)
# E id|Title|Group|immediate-action card title (optional)
# m = memory item on the Immediate Action card; 1 = numbered step; c = condition line; n/a/w = note/caution/warning; r = reference line; t = text
E fire_start|ENGINE FIRE DURING START|Fire & Smoke|ENGINE FIRE DURING START
m STARTER ~ CRANK
m MIXTURE ~ IDLE/CUTOFF
m THROTTLE ~ FULL OPEN
1 STARTER ~ CRANK
1 MIXTURE ~ IDLE/CUTOFF
1 THROTTLE ~ FULL OPEN
1 FUEL PUMP ~ OFF
1 FUEL SELECTOR ~ OFF
1 AIRCRAFT ~ EVACUATE
E fire_flight|ENGINE FIRE – IN FLIGHT|Fire & Smoke|ENGINE FIRE IN FLIGHT
m CABIN HEAT ~ OFF
m FUEL SELECTOR ~ OFF
m THROTTLE ~ MAX PWR
1 CABIN HEAT ~ OFF
1 FUEL SELECTOR ~ OFF
1 THROTTLE ~ MAX PWR
1 FUEL PUMP ~ OFF
1 BAT MASTER SWITCH ~ ON
n If fire remains, EMERG DESCENT
n REF: EMERGENCY LANDING CHECKLIST
E elec_fire|ELECTRICAL FIRE/SMOKE|Fire & Smoke|ELECTRICAL FIRE/SMOKE
m MASTER SWITCH ~ OFF
m CABIN HEAT ~ OFF
1 EMERGENCY SWITCH ~ ON
1 MASTER SWITCH (ALT/BAT) ~ OFF
1 CABIN HEAT ~ OFF
1 EMERG WINDOW ~ OPEN
1 Use Standby Instruments
1 Land at nearest suitable airport ~ ASAP
c *If electrical is needed;
1 BAT MASTER ~ ON
1 ESS BUSS ~ ON
c *If smoke or fumes decrease:
1 Land at nearest suitable airport ~ ASAP
c *If smoke of fumes persist
1 ALT MASTER ~ ON
1 ESS BUSS ~ OFF
1 BATT and ESS TIE CB ~ PULL
1 STANDBY INSTRUMENTS ~ USE
1 LAND AT NRST AIRFIELD ~ ASAP
E runway_malf|ENGINE MALFUNCTION – SUFFICIENT RUNWAY REMAINING|Engine Failure|ABORT
m THROTTLE ~ IDLE
m BRAKES ~ AS REQUIRED
1 THROTTLE ~ IDLE
1 BRAKES ~ AS REQUIRED
c *If sufficient time remaining:
1 FUEL SELECTOR ~ OFF
1 MIXTURE ~ IDLE/CUTOFF
1 IGNITION SWITCH ~ OFF
1 MASTER SWITCH ~ OFF
1 EMERGENCY EGRESS ~ AS REQ'D
E ef_inflight|ENGINE FAILURE INFLIGHT|Engine Failure|ENGINE FAILURE IN FLIGHT
m AIRSPEED ~ 73 KIAS
m BEST LANDING SPOT ~ IDENTIFY
m FUEL PUMP ~ ON
m FUEL SELECTOR ~ CHECK/SWITCH
m MIXTURE ~ FULL FWD
m ALTERNATE AIR ~ OPEN
m IGNITION SWITCH ~ BOTH
1 AIRSPEED ~ 73 KIAS
1 LANDING SPOT ~ IDENTIFY
w Do not attempt to turn back to the departure runway without sufficient altitude. The safest option for a forced landing shortly after takeoff is generally to land straight ahead, or small turns as required to avoid obstacles and hazards.
1 FUEL PUMP ~ ON
1 FUEL SELECTOR ~ CHECK/SWITCH
1 MIXTURE ~ FULL RICH (lean > 5000ft)
1 ALTERNATE AIR ~ OPEN
1 IGNITION SWITCH ~ CHECK BOTH
1 THROTTLE ~ MAX PWR
1 PROP ~ FULL FWD
c *If power restored, land ASAP
c *If power not restored;
1 ENGINE FAIL SECURE ~ COMPLETE
E ef_secure|ENGINE FAILURE SECURE|Engine Failure
1 DECLARE EMERGENCY ~ 121.5
1 TRANSPONDER ~ SQUAK 7700
1 IGNITION ~ OFF
1 FUEL PUMP ~ OFF
1 MIXTURE ~ IDLE/CUTOFF
1 PROP ~ FULL AFT
1 FUEL SELECTOR ~ OFF
1 FLAPS(LANDING ASSURED) ~ SET
1 BAT MASTER ~ OFF
c *Off Airport Landing:
1 SEATBELTS ~ TIGHTEN
1 CANOPY ~ UNLATCH
1 TOUCHDOWN ~ SLOW AS POSSIBLE
E restart|RESTARTING ENGINE|Engine Failure
1 AIRSPEED ~ 80 KIAS
1 FULL TANK SELECTOR ~ Fullest Tank
1 IGNITION ~ CHECK BOTH
1 MIXTURE ~ Appropriate Position
1 ELEC FUEL PUMP ~ CHECK ON
1 ALTERNATE AIR ~ OPEN
c *If engine does not start:
1 MIXTURE ~ LEAN
1 MIXTURE ~ push fwd slowly until start
E gliding|GLIDING|Engine Failure
1 FLAPS ~ UP
1 AIRSPEED
. 76 KIAS ~ 2646 lb
. 73 KIAS ~ 2535 lb
. 68 KIAS ~ 2205 lb
n The glide ratio is 8.8: i.e. for every 1000 ft of altitude loss the maximum distance traveled in still air is 1.45NM. During this the propeller will windmill.
t With a stationary propeller the glide ratio is 10.3, 1.7 NM per 1000' of altitude loss.
E oil_press|LOSS OF OIL PRESSURE|Engine & Fuel
1 OIL TEMP/CHT ~ CHECK
c *If Temps Normal, continue to monitor
c *If temps are rising:
1 ENGINE POWER ~ REDUCE to min a/r
1 LAND ~ ASAP
c *If engine is running rough/smoking:
1 ENGINE ~ SHUT DOWN
1 EMERGENCY LANDING ~ COMPLETE
E high_rpm|HIGH RPM|Engine & Fuel
1 FRICTION ADJUSTER ~ CHECK
1 THROTTLE ~ REDUCE
1 OIL PRESS ~ CHECK
E fuel_flow_loss|LOSS OF FUEL FLOW|Engine & Fuel|FUEL PRESSURE/FLOW LOSS
m FUEL PUMP ~ ON
1 FUEL PUMP ~ ON
1 FUEL SELECTOR ~ SWITCH TANKS
E high_fuel_flow|HIGH FUEL FLOW|Engine & Fuel
1 FUEL PRESSURE/G1000 MSGs ~ Check
c - If FUEL PRESS LO - Low Fuel Press Checklist & Land at nearest airport
c - If Fuel Press Green, or no LO message – defective flow indicator, can be ignored
E low_fuel_press|LOW FUEL PRESSURE|Engine & Fuel
1 FUEL PUMP ~ ON
1 FUEL FLOW ~ CHECK
c *High flow: Possible leak, land ASAP
c *Normal Flow: Defective press indication
E high_oil_temp|HIGH OIL TEMPERATURE|Engine & Fuel
1 EGT/CHT ~ CHECK
c *If both Temps Normal, continue to monitor, suspect bad indication
c *If temps are rising:
1 OIL PRESSURE ~ CHECK
c *If LOW OIL PRESSURE, Ref LOSS OF OIL PRESS checklist
c *If OIL PRESSURE Green:
1 MIXTURE ~ Enrich
1 THROTTLE ~ Reduce
c *If no improvement:
1 LAND ~ Nearest Suitable
E high_cht|HIGH CHT|Engine & Fuel
1 MIXTURE ~ Enrichen
1 OIL TEMP/OIL PRESSURE ~ CHECK
c *If Oil pressure Lo, Ref LOSS OF OIL PRESS
c *If Oil temp high, Ref HIGH OIL TEMP
1 THROTTLE ~ Reduce
c *If no improvement:
1 LAND ~ Nearest Suitable
E mixture_fail|MIXTURE CONTROL FAILURE|Engine & Fuel
1 NEAREST AIFIELD ~ NAVIGATE TO
n During descent, test various power settings to assess available power
c *After Landing:
1 SHUTDOWN CHECKLIST ~ COMPLETE
E throttle_fail|THROTTLE CONTROL FAILURE|Engine & Fuel
c *If sufficient power available:
1 NEAREST AIFIELD ~ NAVIGATE TO
1 POWER ~ CONTROL WITH PROP LEVER
1 PERFORM LANDING W/ ENGINE OFF
n It may be possible to control power with mixture lever or using 1 magneto
c *If power is insufficient, perform EMERG landing
E prop_fail|PROP CONTROL FAILURE|Engine & Fuel
1 NEAREST AIFIELD ~ NAVIGATE TO
1 POWER ~ CNTRL W/ THROTTLE
1 PERFORM NORMAL LANDING
c *If power insufficient, EMERG landing
E starter_malf|STARTER MALFUNCTION|Engine & Fuel
1 THROTTLE ~ IDLE
1 MIXTURE ~ IDLE/CUTOFF
1 IGNITION ~ OFF
1 MASTER SWITCH ~ OFF
E low_voltage|LOW VOLTAGE/ALTERNATOR FAILURE|Electrical & Avionics
1 RPM ~ 1200 OR GREATER
1 CIRCUIT BREAKERS ~ CHECK IN
1 ALT MASTER ~ OFF, then ON
c *If alternator does not reset:
1 ESSENTIAL BUSS ~ ON
1 UNNECESSARY EQUIP ~ OFF
1 LAND ~ WITHIN 30 MINS
c *If PFD info lost:
1 HORIZON EMERGENCY SWITCH ~ ON
E overvoltage|OVERVOLTAGE|Electrical & Avionics
1 ESSENTIAL BUSS ~ ON
1 ALT MASTER ~ OFF
1 UNEEDED ELECTRICAL EQUIP ~ OFF
1 LAND ~ Nearest Suitable Airfield
E mfd_pfd|MFD or PFD FAILURE|Electrical & Avionics
1 DISPLAY BACKUP BUTTON ~ PUSH
E ahrs|AHRS FAILURE|Electrical & Avionics
1 STANDBY Attitude, Mag Compass ~ USE
1 COURSE ~ Set using digital window
E adc|ADC FAILURE|Electrical & Avionics
1 STANDBY ASI/ALT ~ USE
1 Land as soon as practical at suitable airfield
E bad_displays|ERRONEOUS OR LOSS OF ENGINE AND FUEL DISPLAYS|Electrical & Avionics
1 Set power based off throttle lever position, engine noise, and speed
1 Monitor other indications to determine health of the engine
1 Use known power settings from AFM Table 5.3.2 for approximate fuel flow values
1 Use other system information, such as annunciator messages, ENGINE SYSTEM page, AUX-TRIP PLANNING page to safely complete the flight
E ess_bus|ESSENTIAL BUS ONLY EQUIPMENT|Electrical & Avionics
r ADC (A/S, Alt, V/S, OAT, TAS)
r AHRS (Attitude, Heading)
r PFD (in composite mode)
r Pitot Heat
r Flaps
r Comm 1
r GPS/NAV 1
r Transponder
r Landing Light
r Instrument flood lights
r Engine instruments
r Starter
E main_avionics_bus|MAIN & AVIONICS BUS ONLY EQUIPMENT|Electrical & Avionics
r Comm 2
r GPS/Nav 2
r MFD
r Electric fuel pump
r Instrument lights
r Strobe lights
r Position lights
r Taxi lights
E spin|SPIN RECOVERY|Flight & Landing|SPIN RECOVERY
m THROTTLE ~ IDLE
m AILERON ~ NEUTRAL
m RUDDER ~ FULL OPPOSITE SPIN ROTATION
m ELEVATOR ~ FULL FORWARD
1 THROTTLE ~ IDLE
1 AILERON ~ NEUTRAL
1 RUDDER ~ FULL Opposite Spin rotation
1 ELEVATOR ~ FULL FWD
1 FLAPS ~ UP
c *When rotation stops:
1 RUDDER ~ NEUTRAL
1 ELEVATOR ~ pull carefully to lvl flight
E tire|LANDING WITH DEFECTIVE MAIN TIRE|Flight & Landing
1 ATC ~ ADVISE
n Land on edge of runway correlating to intact tire (put drag in the middle)
1 LAND ~ WING LOW ON INTACT TIRE
1 DIRECTIONAL CNTRL ~ RUDDER/BRAKES
E brakes|LANDING WITH DEFECTIVE BRAKES|Flight & Landing
n If possible, land on grass strip to increase rolling resistance
c *If time remaining:
1 FUEL SELECTOR ~ OFF
1 MIXTURE ~ IDLE/CUTOFF
1 IGNITION ~ OFF
1 MASTER ~ OFF
E icing|ICING|Flight & Landing
1 ICING AREA ~ LEAVE IMMEDIATLY
1 PITOT HEAT ~ ON
1 CABIN HEAT ~ ON
1 DEFROST ~ ON
1 RPM ~ INCREASE TO PREVENT PROP ICE
1 ALTERNATE AIR ~ OPEN
1 WINDOWS ~ OPEN IF REQUIRED
1 ALTERNATE STATIC ~ ON IF REQ'D
1 WINDOWS ~ CLOSED IF ALT STATIC OPEN
E co|CARBON MONOXIDE CONTAMINATION|Cabin
1 CABIN HEAT ~ OFF
1 VENTILATION ~ OPEN
1 WINDOWS/CANOPY ~ OPEN
E door|DOOR WARING LIGHT ON|Cabin
1 AIRSPEED ~ REDUCE
1 CANOPY ~ Check visually if closed
1 Rear pax door ~ Check visually if closed
c Canopy or Rear Door Unlocked
1 AIRSPEED ~ BELOW 140 KIAS
1 LAND ~ Nearest Suitable
w Do not try to lock the rear door in flight. The safety latch may disengage and the door opens. Usually this results in a separation of the door from the airplane.
