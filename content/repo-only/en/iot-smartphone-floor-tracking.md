---
title: "Walking Activity and Floor Recognition from Smartphone Sensors — From a Collection App to a Real-Time Recognizer with Vertical Acceleration, Thigh Angle and a Kalman Filter"
dek: "A two-person team project that tracks walking, stairs, elevator rides, standing still and the current floor inside a building using only smartphone sensors. I summarize the collection app and server I built, and the December 13 final report, in which adding elevator-departure detection, the thigh angle and a Kalman filter to a baseline SVM recognizer raised accuracy on five front-pocket recordings from 81.40% to 92.29%. The thresholds were set while looking at the same recordings, so the gains may be smaller on new ones."
date: 2026-12-12T09:06:00+09:00
category: "Log"
readtime: "15 min read"
tags:
  - iot-floor-tracking
  - smartphone-sensing
  - ios
publish: true
---

> [!tldr] At a glance
> - **The task**: Using only smartphone sensors (accelerometer, gyroscope, magnetometer, barometer), track four walking activities (walking, going up stairs, going down stairs, elevator) and the current floor inside a building. It is a two-person team project that started in November 2026, and the final report was made on December 13. This post describes the repository as of December 13.
> - **What I did**: I built the iPhone sensor collection app and a web sensor server. To the real-time recognizer I added a detector that finds elevator departures and arrivals from vertical acceleration, a stairs decision from the thigh angle of a front-pocket phone, and a Kalman filter that withdraws a false stairs decision within a second. I collected the five iPhone front-pocket recordings used for evaluation and wrote the final report in the ICML template (`report` branch). A teammate built the Android app, the offline estimator, the real-time `live-monitor`, the walking/idle classification study and a separate four-page report (`report2`), and also edited the data and method sections of the final report.
> - **Results**: Training with one recording left out and scoring it, overall accuracy went from 81.40% for the baseline SVM recognizer to 92.29% with all three additions. The median time to notice went from 2.18 s to 1.06 s for the elevator, from 4.15 s to 0.89 s for walking, and from 2.64 s to 1.07 s for climbing stairs.
> - **Limits**: The SVM was trained with the scored recording left out, but the thresholds of the three fixes were set by hand while looking at the same recordings. There are only five recordings (27.3 min) by one person with one iPhone in one building, with three elevator rides, and floor accuracy was not measured. The report branch is not yet merged into `main`.

## Background and goals

This project is a team assignment for the course **Convergent IoT Project Design**. According to Part 1 of the document where I organized the assignment guidelines (`term-project-analysis.md`), the requirements are to classify the user's activity into four classes (walking, going up stairs, going down stairs, and using an elevator) and to track the current floor inside a building. The allowed assumptions are that the phone is always in a pocket or held fixed in the hand, that the user walks slowly, and that the user starts on floor 1 by pressing a button in the app. No separate infrastructure may be used, but existing Wi-Fi routers may. The target building is Building 208.

Part 2 of the same document says that it contains my own interpretation and suggestions that are not in the original assignment text, and it lists the difficulties as follows.

- The four classes do not include "standing still", so an `idle` state has to be added internally.
- Stairs have a step signal and elevators do not. Air pressure changes in both, but it changes faster in an elevator, and vertical acceleration appears at departure and at stop. Inside an elevator, which is a metal box, the magnetic field magnitude fluctuates and Wi-Fi tends to weaken, the document noted.
- The floor is determined by adding the relative altitude to the reference pressure of the starting floor. It estimated the pressure difference per floor at about 0.35–0.5 hPa (about 0.12 hPa/m).
- The hard cases it named are telling apart waiting for an elevator from boarding it, and confusing `idle` with `elevator`.

Issue #2 explains that while one is in an elevator waiting for it to depart, the sensor values are the same as when standing still, so the elevator is the class that real-time estimation gets wrong most often. A teammate's estimator README also says that standing still inside a stopped elevator cannot be told apart and is treated as `stationary`. However, the issue's explanation is an observation, and it does not give numbers such as per-class error rates. The December 12 report deals, with numbers, with a different problem: the barometric pressure arrives late, so the departure and arrival of an elevator are noticed late. I summarize it in the Results section.

The final report narrowed the assumptions the assignment allows. It assumes the phone is in a front trouser pocket, that recognition starts on floor 1, and that the user moves only between floors 1–6 of Building 208. To handle waiting for an elevator or standing in a corridor, it adds **standing still** to the four activities and outputs five.

## Project and team

This is a two-person team assignment. The code is in the public repository `hanbin5/IoT`. As of December 13, the elevator report branch has been merged into `main` through [PR #6](https://github.com/hanbin5/IoT/pull/6), while `fewer-walk-features`, `improve-activity-detection` (the teammate's) and `report` (the final report) are not merged. I divided the roles by commit authors and issue authors. All dates are in Korea Standard Time (KST).

| Area | Location | Owner | Evidence |
|---|---|---|---|
| Assignment analysis document | `term-project-analysis.md` | Me | Commit `1899868` (11/11) |
| iOS sensor collection app | `ios-app/` | Me | `1899868`, `3a16a58` (11/23) |
| Web sensor server, recording summary, data export | `web-sensor/` | Me | `1899868`, `3a16a58`, `716b816` (11/25) |
| 9 iPhone hand-held recordings | `estimator/measurement/` | Me | `716b816`, `8292647` (12/10) |
| 5 iPhone pocket recordings and 1 hand-held recording | `estimator/measurement/` | Me | `843f006`, `fce194f`, `08464dd`, `05c2f71` (12/12), `5764e0a`, `d75f206` (12/13) |
| Real-time classifier, benchmark, stairs report | `analysis/` | Me | `a7f3493`, `944c4bf`, `25e4c2e`, `864a008` (12/12) |
| Stairs from the thigh angle; no elevator call when the phone is handled | `analysis/thigh.py`, `realtime.py` | Me | `30c6e49`, `c1dcff9` (12/12) |
| Kalman filter that withdraws false stairs | `analysis/thigh_live.py` | Me | `e091519` (12/13) |
| Elevator report and its recomputation | `README.md` (`main`) | Me | `05db8d8`, `04c312b` (12/12), `d784302`, PR #6 merge `ac0569e` (12/13) |
| Classifier that notices walking sooner | `fewer-walk-features` branch | Me | `1a6cac3` (12/12) |
| Final report (LaTeX, ICML template) with build and reproduction scripts | `report/` (`report` branch) | Me | `969801c`, `57e8665`, `5923fd5`, `98cb963`, `fedfb55` (12/13) |
| Edits to the final report's data and method sections | `report/` | Teammate | `f77f4f1`, `24fac9e`, `5a02e64` (12/13) |
| Reporting missing labels in Android recordings; proposing the elevator boarding experiment | Issues #1, #2 | Me | Issue author (12/12) |
| Android app | `for_android/` | Teammate | `d0cf3ba` (11/18), `f946fb2` (11/30) |
| Offline rule-based estimator | `estimator/` | Teammate | `9cd376f` (11/25) |
| Real-time `live-monitor` and labeling screen | `live-monitor/` | Teammate | `0bf89f8` (12/11), `0721daa` (12/12) |
| Android recordings (including the 23:19 one with floor labels) | `estimator/measurement/` | Teammate | `9cd376f`, `0bf89f8`, `5b9d8ff`, `26a0f34`, `904213e` |
| Walking/idle classification study | `analysis_walk-idle/` | Teammate | `f7ff017` (12/12) |
| Classifier experiments; ground-truth floor input in the monitor | `improve-activity-detection` branch | Teammate | `e9ac5f0`, `2431236`, `92c5dd4`, `21f1357` (12/12–12/13) |
| Separate four-page Korean report | `report2/` (`report` branch) | Teammate | `df31d75` (12/13) |

Because the split is by commit author, it cannot show how we actually collaborated, and I summarize the teammate's work only as far as needed.

## Approach

### Sensors and data format

The recorded signals are acceleration, gyroscope, gravity, magnetic field, orientation (quaternion), and barometric pressure. The iPhone app receives CoreMotion device motion at 100 Hz (reference frame `xArbitraryCorrectedZVertical`) and pressure from `CMAltimeter` about once per second. A commit message gives the pressure interval as about 1.07 seconds. Acceleration is stored in m/s² by multiplying the user acceleration (gravity removed) by 9.80665, and the magnetic field is stored as the calibrated value in µT. Timestamps are converted from time elapsed since device boot to epoch nanoseconds, so that the time unit matches the Android recordings.

| File | Contents | Current status |
|---|---|---|
| `motion.csv` | `time` (epoch ns), `acc_*`, `grav_*`, `gyro_*`, `mag_*` (µT), `mag_accuracy`, `quat_*` | In all recordings |
| `barometer.csv` | `time`, `pressure_hpa`, `rel_alt_m` | In all recordings |
| `label.csv` | `time,label` — `walk`, `idle`, `stairs_up`, `stairs_down`, `elevator_up`, `elevator_down` | Only in recordings that have labels |
| `meta.json` | Recording information such as start time, duration, and carry position | In every recording |
| `event.csv` | `time,event` — `boarded`, `door_closed`, `exited` | Only in one 12/12 iPhone pocket recording and the 23:19 Android recording (requested in issue #2) |
| `floor.csv` | Ground-truth floor | Only in the 12/12 23:19 Android recording |
| `echo.csv`, `sound.csv` | Summary of the sound reflected from a 17–21 kHz chirp; loudness per frequency band | In two Android recordings from 12/12 and six iPhone recordings from 12/12–12/13 |
| `wifi.csv` | `time,ap,rssi,frequency` | Only in two Android recordings from 12/12 |
| `ble.csv`, `ble_device.csv` | Bluetooth signal strength records | In six iPhone recordings from 12/12–12/13 |

`label.csv` holds the ground-truth segments used for accuracy evaluation and training. `event.csv`, `echo.csv`, `sound.csv`, and `wifi.csv` are the files that issue #2 requested for the elevator boarding experiment, and the iPhone recordings have Bluetooth files instead of `wifi.csv`. The iPhone app code that records these files is not in the repository yet, so the iPhone app described below is the repository version, which does not record them. `ap` in `wifi.csv` is a number used only within a recording, and there are no SSID or BSSID columns.

### iPhone app: local-first, segment labels, carry position

The app is built with SwiftUI. In the November 23 commit (`3a16a58`), I changed it to a **local-first** structure. Every recording is first saved on the phone under `Application Support/Recordings/{sessionId}/`, every second, as `items.jsonl` (one JSON line per sensor value) and `meta.json`, and the recordings to send to the server are chosen and sent later. Real-time upload is an optional feature that is turned on in settings. When it is on and more than 120,000 values (about 20 minutes) could not be sent, the upload queue drops the oldest values first, but the recording on the phone keeps all of them. For a recording that was cut off because the app was terminated midway, the summary (`meta.json`) is recovered by re-reading `items.jsonl`. To keep recording with the screen off, the app is kept alive with location updates (`UIBackgroundModes: location`). The settings screen states that this permission is used only for that purpose and that location values are not stored.

Labels are kept only as time segments. Before recording I choose the starting action (`시작 동작` in the app), and during recording I change segments by pressing an action button (`walk`, `stairs_up`, `stairs_down`, `elevator_up`, `elevator_down`, `idle`). After recording, I can fix or delete segments in the label editing screen. The segments are stored in `meta.json`, not in `items.jsonl`, and are passed to the server as `label.csv`.

The **carry position (placement)** is recorded once per recording, chosen from `hand_front`, `hand_swing`, `pocket_front`, `pocket_back`, `jacket_pocket`, `bag`, and `ear`. It is not changed during a recording; the default is `hand_front`, and after that the last choice is remembered. It can also be changed after uploading, and the change is synchronized to the server's `meta.json`.

Recordings are sent by choosing them from a list. The first batch carries `replace:true` and the metadata (including the carry position), so uploading the same recording again overwrites it. For recordings that are on the server, I can fix labels or delete them from the app's “Server recordings” list (원문: “서버의 녹화”).

### Web sensor server

`web-sensor/server.py` uses only the Python standard library (`ThreadingHTTPServer`), with no external packages, and by default listens only on `127.0.0.1:8000`. The endpoints it accepts are as follows.

- `POST /app`: the upload from the iOS app. The body is `sessionId`, `deviceId`, `meta`, and `payload` (sensor name, epoch ns timestamp, value), and it is stored as per-sensor CSV files and `meta.json` in `data/{start time}-app/`.
- `POST /data`, `POST /sensorlogger`: endpoints that accept the format sent by `index.html` opened in iPhone Safari (Safari grants motion sensor permission only on HTTPS pages, so the server also handles the chunked body that `tailscale serve` forwards) and the HTTP Push format of the Sensor Logger app.
- `GET /recordings` and `POST /recordings/labels`, `/recordings/meta`, `/recordings/delete`: the app's list of recordings on the server, label and carry position edits, and deletion. Deletion moves the folder to `data/.trash`.

`recordings.py` checks and summarizes the collected recordings: their length, gaps (more than 0.1 seconds for motion and more than 3 seconds for pressure), duplicate samples, and the consistency between labels and altitude changes. `export_dataset.py` picks only real app recordings from the server's `web-sensor/data/` (which is not uploaded to Git), excluding simulator recordings and test recordings from before November 24, and copies them to `estimator/measurement/`. It aligns the column order with the Android recordings, sorts by time and removes duplicates, and deletes `deviceId` from `meta.json`.

### From recordings to the estimator and live monitor

```text
[iPhone app — me]  saved on the phone (items.jsonl, meta.json) → chosen recordings sent with POST /app
        ↓
[web-sensor/server.py — me]  per-sensor CSVs, label.csv, meta.json in data/{start time}-app/
        ↓  export_dataset.py (column order cleanup, deviceId removed)
[estimator/measurement/{recording}/]  motion.csv, barometer.csv, label.csv, meta.json
        ↑  (Android app — teammate: saved in on-phone SQLite → ZIP export or upload)
        ↓
[estimator/analyze.py — teammate]  offline, rule-based estimation
[live-monitor — teammate]          real-time (causal) estimation, replays saved recordings (replay.py)
[analysis/realtime.py, thigh_live.py — me]  the final report's real-time recognizer; scored by streaming each recording from the start
```

The teammate's **offline estimator** (`estimator/analyze.py`) is a rule-based program that reads only `motion.csv` and `barometer.csv`. Every 0.5 seconds it outputs one of `stationary`, `walking`, `stairs_up`, `stairs_down`, and `elevator` (with direction), together with the floor. It computes the barometric height with a 1-second median filter and a robust slope over a window of about 6 seconds, and it detects steps from the 0.5–8 Hz component of the acceleration along the gravity direction. The floor changes by hysteresis: it switches when the height stays within 0.75 m of a level in the height table in `building.json` (0, 3.6255, 7.0293, 10.5179, 14.0204, and 17.7285 m relative to floor 1, covering only floors 1–6 of this building) for about 2 seconds. The height table was calibrated with two recordings, `stair_up` and `ev_up`. The starting floor has to be specified by the user, and because the estimator needs future data, it cannot be used on real-time input.

**`live-monitor/`** is a server that receives sensor data in real time and determines the activity and the floor causally. With Python 3.10 or later and no extra installation, starting `server.py` receives sensor data at `/app`, serves the state at `/api/state`, and stores data in SQLite. A new measurement must start on floor 1, and the reference is set automatically once 3 stable seconds are secured after the phone is put in the pocket. In v2, the output interval was reduced from 0.5 seconds to 0.25 seconds, and a screen (`LABELING_ko.md`) was added where, in a laptop browser, action labels are attached with the 1–6 keys and `label.csv` and the sensor data are exported as a ZIP.

### The final recognizer: a baseline SVM and three additions

The final report's recognizer (`analysis/realtime.py`, `thigh_live.py`) uses only the sensor data received so far and outputs an activity every 0.2 s. It resamples the inertial signals to 50 Hz, splits acceleration into vertical and horizontal components using the gravity direction the operating system provides, and three linear SVMs give the probabilities of walking, of moving on stairs and of riding an elevator.

- **Walking**: acceleration RMS over the last 1 s and 3 s, band energies and the dominant frequency of vertical acceleration over a 2.56 s window, and the rate and size of step candidates
- **Stairs**: vertical velocity, the slope of barometric height over the last 2 s and 4 s, rotation rate, and step frequency. Up and down are told apart by the direction in which height changes.
- **Elevator**: vertical velocity, barometric slope, slow vertical acceleration, and changes in magnetic field magnitude

There are six internal states (level walking, stairs up and down, elevator up and down, standing still), and the probability of staying in the same state is set to 0.99 to suppress frequent switching. The output merges the two elevator directions into one.

The **floor** is computed from the starting pressure P₀ as Δh = 44330·(1 − (P/P₀)^(1/5.255)) m. Pressing on the pocket briefly raises the pressure and makes the height read low, so when the last 1.2 s hold at least five pressure samples, the 80th percentile of their heights is used. The reference height of each floor was measured by going between floors 1–6 of Building 208 by stairs and elevator. The floor changes only while moving on stairs or in an elevator or within 3 s after, and only when the nearest floor is less than 1.2 m away. At other times, when the current floor is less than 1.5 m away, 2% of the difference is added to its reference height to follow slow barometric drift.

Scoring this baseline on the five front-pocket recordings showed two problems. It noticed the elevator only 2.18 s after departure (median), and it called 77.4 s of walking stairs, 86.0 s of walking standing still and 31.8 s of climbing stairs walking, and it noticed the start of walking 4.15 s late. So I added the following three things.

**① Elevator departure: cumulative sum of vertical acceleration.** When an elevator departs it accelerates to one side at about 0.5 m/s² for about 3 s, and when it stops it accelerates to the other side. It is hard for a standing person to keep accelerating to one side for more than 2 s, so this is a cue that does not have to wait for the barometer. Integrating vertical acceleration to measure elevator travel also appears in [Song et al. (2014)](https://doi.org/10.1109/WoWMoM.2014.6918959) and [De Cock et al. (2021)](https://doi.org/10.3390/s21134565). With x(k) the upward acceleration minus the sensor bias, accelerations smaller than 0.15 m/s² are discarded and the upward and downward parts are accumulated separately (CUSUM). k is the sample index and Δt the sample interval.

```text
S↑(k) = max(0, S↑(k-1) + ( x(k) - 0.15) · Δt)
S↓(k) = max(0, S↓(k-1) + (-x(k) - 0.15) · Δt)
```

When one side passes 0.2 m/s the elevator is taken to have departed in that direction, and when the horizontal acceleration over the last second is below 0.2 m/s², meaning the person is not moving, the threshold is lowered to 0.05 m/s. No departure is looked for while walking, and an arrival is when the opposite side passes 0.4 m/s and the acceleration settles. If the barometric height has not changed after 5 s, the departure is cancelled. Handling the phone or putting it in a pocket makes the magnetic field and pressure jump and the SVM mistakes that for an elevator, so for 5 s after walking or handling the phone, it says elevator only if a departure was found. How this detector was built is in the elevator report in the Results section.

**② Stairs and walking: the thigh angle.** The whole body sways about the same on level ground and on stairs, but a phone in a front pocket moves with the thigh, so the phone's tilt is the thigh angle ([Muñoz Diaz, 2015](https://doi.org/10.3390/s150409156)). Going up, the thigh is lifted about 17° more than on level ground to put the foot on the next step; going down, the body stays behind the front foot and the thigh is extended about 15° less. The axis the phone rotates about most while walking is taken as the axis of the thigh swing, and for each step the most lifted and the most extended angles are measured. The reference differs by person and pocket, so the median of the last 12 steps walked while barometric height barely changes (less than 0.05 m/s) is that person's level reference. Classifying activity from the thigh angle follows [Morino and Takahashi (2021)](https://doi.org/10.18494/SAM.2021.2977).

![Scatter plot of each step in the pocket recordings: degrees lifted more than the level reference (vertical axis) against degrees extended less (horizontal axis). Walking clusters near the origin, stairs up at the top and stairs down on the right; dashed lines are the real-time thresholds](/figures/iot-smartphone-floor-tracking/final-thigh-angle.webp)

*Figure 1. For each step in the pocket recordings, the angle lifted more and the angle extended less than the level reference. This is an offline computation that sees the whole recording; the dashed lines are the real-time thresholds.*

In real time the decision is made from a single step, so the thresholds are strict. A step lifted more than 10° above level with a fore-aft swing more than 5° wider is stairs up, and one extended more than 10.5° less is stairs down. Two level steps in a row end the stairs, but if the body has turned more than 80° it is a landing, and the recognizer waits up to 5 s. Walking and standing still are also decided directly from whether the leg swings: walking starts when the leg's angular velocity exceeds 30°/s with up-and-down motion, and stops below 15°/s. If the phone tilts more than 35° in a second it is being put in or taken out of the pocket and is not counted as walking, and if the phone's long axis is not aligned with gravity while walking it is in the hand, so the baseline's answer is used as is.

**③ Withdrawing false stairs: a Kalman filter.** The thigh angle notices stairs quickly but sometimes calls a single level step stairs. Stairs without a change in height are wrong, but the iPhone barometer arrives once a second and about 1.1 s late, so checking with the barometer alone took 5 s. So I combined acceleration (not late, but errors accumulate when integrated) and pressure (no accumulation, but late) with a linear Kalman filter ([Tanigawa et al., 2008](https://doi.org/10.1109/WPNC.2008.4510374)). The state is height, vertical velocity and accelerometer bias; it predicts by integrating vertical acceleration at 50 Hz, and when a barometric height arrives it corrects the state from 1.1 s earlier and re-integrates the acceleration since then to bring it to the present. If, 0.7 s after a stairs decision, the 1.2 s mean of the Kalman height has not moved 0.15 m in that direction, the stairs decision is withdrawn. For 0.6 s afterwards no stairs are called, and for 60 s stairs also require the height to change by more than 0.1 m/s.

![The moment a level step was mistaken for climbing stairs: barometric height (a dot every second) and Kalman-filter height (1.2 s mean), with bars for the ground truth, the decision checked by the barometer alone, and the decision checked by the Kalman filter. The barometer alone keeps saying stairs for about 5 s; the Kalman filter withdraws within a second](/figures/iot-smartphone-floor-tracking/final-kalman-withdraw.webp)

*Figure 2. A moment where level walking was mistaken for climbing stairs (iPhone, pocket). Checked by the barometer alone, it said stairs for 5.0 s; the Kalman filter saw within 0.8 s that the height had not risen.*

### Privacy handling

The handling described in the repository and the issues is as follows (the iOS app's use of the location permission is described in the iPhone app section above).

- `export_dataset.py` removes `deviceId` from `meta.json` when iPhone recordings are put into the repository. The server by default listens only on a local address, and `web-sensor/data/` is excluded from Git.
- For the sound recording in issue #2, the request was to save no audio files and keep only computed values. The analysis document also noted that a microphone can record nearby conversations, which is a privacy concern.
- For the Wi-Fi recording in issue #2, the request was to leave out the SSID and BSSID, because the repository is public, and to write a number that is used only within a recording (`ap`) instead.

## Results

This section covers, in turn, the collected data, the results of the December 13 final report, the elevator and stairs reports written along the way, and the output of the teammate's estimator. The reports use different sets of recordings, so the numbers are not mixed and are given separately for each set.

### Collected data

As of December 13, `estimator/measurement/` has 25 items.

| Category | Recordings | `label.csv` | Notes |
|---|---|---|---|
| iPhone hand-held (11/24–11/30, `hand_front`) | 9 | Yes | 4 elevator rides |
| iPhone hand-held (12/13, `hand_front`) | 1 | Yes | – |
| iPhone front pocket (12/12–12/13, `pocket_front`) | 5 | Yes | The final report's dataset (27.3 min, 3 elevator rides) |
| Android 12/12 | 5 | Yes | The 23:19 recording also has `floor.csv` (ground-truth floor) |
| Android for calibration (`ev_up`, `ev_down`, `stair_up`, `stair_down`) | 4 | No | – |
| Android `sensor-recordings51` | 51 folders | No | 4 are identical to the calibration ones, so 47 are new |

Of the five iPhone front-pocket recordings, two are stairs recordings, one holds walking and standing still, and one holds elevator rides. The two December 13 recordings were committed while still uploading and were cut short; the same day I re-uploaded them in full (299 s and 332 s) with labels (`d75f206`). The labels that issue #1 asked for, for the calibration recordings and `sensor-recordings51`, are still not in the repository as of December 13.

### Final report: the baseline recognizer plus three additions (Dec 13)

The final report (“Indoor Walking Activity and Floor Recognition Using Smartphone Sensors” (원문: “스마트폰 센서를 이용한 실내 보행 활동과 층 인식”), `report` branch) evaluates only on the five iPhone front-pocket recordings (27.3 min). Hand-held recordings were left out because the thigh angle can only be measured with the phone in a front pocket, and the teammate's Android recordings were left out because the device and person differ. Each recording was left out in turn, the SVMs were trained on the other four, and the left-out recording was streamed from the start as if in real time and its decision every 0.2 s was scored. Excluding moments without labels and stretches of unusual walking, 1562.4 s were scored.

Labels were left by a second person pressing an app button when the activity changed. Walking of 5 s or less between stairs in the same direction counts as a landing and is part of the stairs, and waiting in an elevator for it to depart counts as standing still. The actual elevator travel was aligned with barometer and vertical acceleration after the recording ended, with up to 2 s added for the doors opening.

Adding one fix at a time, four stages were compared with the same model and the same ground truth: the baseline recognizer (SVM), plus the elevator cumulative sum (+CUSUM), plus the thigh angle with stairs checked only by barometric height (+thigh), and with the check switched to the Kalman-filter height (+Kalman).

| Accuracy and recall (%) | SVM | +CUSUM | +thigh | +Kalman |
|---|---:|---:|---:|---:|
| Overall accuracy | 81.40 | 81.91 | 91.05 | **92.29** |
| Mean recall over activities | 83.81 | 85.65 | 91.40 | **92.26** |
| Level walking | 78.66 | 78.92 | 92.01 | 93.54 |
| Stairs up | 84.56 | 84.56 | 89.76 | 92.47 |
| Stairs down | 90.22 | 90.22 | 94.38 | 94.38 |
| Elevator | 85.59 | 93.69 | 93.69 | 93.69 |
| Standing still | 80.01 | 80.84 | 87.14 | 87.21 |
| Accuracy without 3 s around transitions | 90.87 | 91.04 | 95.66 | 97.25 |

The cumulative sum raised elevator recall from 85.59% to 93.69%, and the thigh angle raised walking, stairs and standing still together, adding 9.1 percentage points of overall accuracy. The Kalman filter corrected false stairs early and added another 1.2 points.

![Time bars for one recording: the ground truth and the decisions of the four stages SVM, plus vertical-acceleration accumulation, plus thigh angle, plus Kalman filter, with per-stage accuracies 66.3%, 67.5%, 82.5% and 85.4% on the right](/figures/iot-smartphone-floor-tracking/final-stages-timeline.webp)

*Figure 3. Ground truth and per-stage decisions for one recording (about 5 min). The baseline notices stairs several seconds late and keeps saying stairs briefly after they end, and in one stretch calls level walking stairs down. Adding the cumulative sum brings the elevator moment closer to the truth; adding the thigh angle makes the stairs boundaries nearly match but creates short false stairs on level ground, which the Kalman filter corrects early.*

**Time to notice** was measured on activities that last at least 3 s by label, from the change of activity until the recognizer starts getting that activity right for at least 1 s in a row. Allowing for error in the label times, the search starts 1 s before, and getting it right early counts as 0 s.

| Median (s); number noticed in parentheses | SVM | +CUSUM | +thigh | +Kalman |
|---|---:|---:|---:|---:|
| Level walking (31) | 4.15 (31) | 4.05 (31) | 0.89 (31) | 0.89 (31) |
| Stairs up (12) | 2.64 (10) | 2.64 (10) | 0.84 (12) | 1.07 (12) |
| Stairs down (6) | 2.01 (4) | 2.01 (4) | 0.79 (5) | 0.79 (5) |
| Elevator (3) | 2.18 (3) | 1.06 (3) | 1.06 (3) | 1.06 (3) |
| Standing still (16) | 1.91 (15) | 1.87 (16) | 1.10 (16) | 1.10 (16) |

No stair climb is missed any more. Climbing gets slower in the Kalman stage, from 0.84 s to 1.07 s, because for 60 s after a stairs decision is withdrawn the height change is also checked. There are only three elevator rides, so that number is for reference only, and these times come from replaying recordings and do not include the delay before the app screen shows the result.

**False stairs** are stretches called stairs where the truth is not stairs. The baseline had 10 of them totalling 14.6 s; with the thigh angle they grew to 11 totalling 21.0 s, the longest 5.0 s. Checking with the Kalman filter cut them to 9 totalling 6.8 s, the longest 1.8 s.

**The remaining errors** are mostly at the moments when the activity changes. The 3 s on either side of label changes are 392.6 s, 25.1% of the total, but 88.2 s (73.3%) of the 120.4 s the final stage gets wrong fall there. The three fixes cut the wrong time near transitions from 183.8 s to 88.2 s and elsewhere from 106.8 s to 32.2 s. In the final stage the largest remaining confusions are level walking called stairs (25.8 s), stairs called level walking (20.6 s), and walking and standing still swapped (55.6 s). Labels left by pressing a button can be off by about a second, so part of the error near transitions is label error.

**The floor** was implemented but its accuracy was not measured, because this dataset has no ground-truth floor numbers.

Only the SVM was trained with the scored recording left out; the thresholds of the cumulative sum, the thigh angle and the Kalman filter were set by hand while looking at the same recordings. So the numbers for the stages with fixes may be more optimistic than performance on new recordings.

### The teammate's four-page report (Dec 13)

In `report2/` on the same branch is a separate four-page Korean report by the teammate, “Indoor Activity Recognition and Floor Estimation Using Smartphone Inertial Sensors and a Barometer” (원문: “스마트폰 관성 센서와 기압계를 이용한 실내 동작 인식과 층 추정”). It uses the same family of methods: it first decides the stairs direction from thigh motion and verifies it with height change, and it finds elevators by accumulating vertical acceleration. According to its abstract, overall accuracy over five states, evaluated by leaving out each of 20 recordings in turn, is 90.89%, and the floor agreement on the one recording with ground-truth floors is 85.33%. Its recordings differ from the final report's five, so I do not compare the two reports' numbers.

### Elevator report (written Dec 12, recomputed Dec 13)

This is the report that built the cumulative-sum detector above, “How I Improved the Elevator Judgement” (원문: “엘리베이터 판단을 어떻게 개선했나”). I first wrote it on December 12; on December 13 I recomputed every number and figure with `main`'s classifier and 69 recordings, and it became `main`'s [`README.md`](https://github.com/hanbin5/IoT/blob/main/README.md) through [PR #6](https://github.com/hanbin5/IoT/pull/6). The values below are the recomputed ones. The set mixes hand-held and Android recordings, so I do not compare it with the final report's numbers.

The earlier classifier noticed elevators mainly through the barometer, which arrives late. The barometric height lags the actual height by a median of 0.8 s (0.7–1.4 s) on the iPhone and 0.6 s (0.2–1.1 s) on Android, and the iPhone barometer arrives only every 1.07 s. On top of that comes the time to confirm it is travel and not noise, and after the stop the pressure follows late, so the classifier keeps saying elevator for a while.

![Graphs overlaying the actual height from acceleration and the barometric height for one elevator ride on an iPhone (left) and on Android (right). The bars below show the actual ride time and the time the existing classifier called elevator, which notices both the departure and the arrival late](/figures/iot-smartphone-floor-tracking/ride-barometer-vs-actual.webp)

*Figure 4. Height for one ride each (left iPhone, right Android). The actual height is vertical acceleration integrated twice, with its total change fitted to the barometer. For these two rides the existing classifier noticed the departure 1.7 s and 2.4 s late and the arrival 3.9 s and 5.5 s late.*

Overlaying the 28 rides found in 69 recordings (130 min), at departure the elevator accelerates to one side at about 0.5 m/s² for 2.4–3.6 s, and at the stop to the other side. As prior work that found elevators from acceleration, the report cites [De Cock et al. (2021)](https://doi.org/10.3390/s21134565).

![Graph of the vertical acceleration of elevator rides aligned at the departure time (left) and the arrival time (right). Shortly after departure it is around +0.5 m/s², and shortly before arrival around −0.5 m/s², with a similar shape in every ride](/figures/iot-smartphone-floor-tracking/ride-acceleration.webp)

*Figure 5. Vertical acceleration with gravity removed, positive in the direction of travel. The left panel aligns 28 rides at departure and the right panel 27 at arrival. Thin lines are single rides and the thick line is the median.*

![Graph stacking, on one time axis, the vertical acceleration of a ride up in an elevator with an iPhone in hand, the accumulated values with the departure and arrival thresholds, the barometric height, and the ground truth with the judgement with the detector off and on. Solid black lines mark the actual departure and arrival, and dashed pink lines the moments the detector noticed them](/figures/iot-smartphone-floor-tracking/ride-gt-vs-prediction.webp)

*Figure 6. A ride up with an iPhone in hand. Solid black lines (GT) are the actual departure and arrival, and dashed pink lines the moments the detector noticed them: 0.5 s after the departure and 0.1 s after the arrival.*

| Same recordings, same ground truth | Detector off | Detector on |
|---|---:|---:|
| Time to notice a departure (28 rides, median) | 2.3 s | **0.8 s** |
| Time to notice an arrival (26 rides, median) | 3.7 s | **0.1 s** |
| Time called “elevator” with no ride (130 min of recordings) | 61 s | **8 s** |
| Overall accuracy (18 labeled recordings, 61 min) | 86.0% | **87.0%** |
| Elevator recall | 84.5% | **93.1%** |
| Share of “elevator” time that was right | 80.8% | **95.8%** |

Accuracy was scored by leaving out each of the 18 labeled recordings in turn, and walking and stairs are almost unchanged. For arrivals, one ride with a wrong ground-truth time and one where the recording ended before the arrival was noticed were left out. On its own the detector found 27 of 28 rides and never fired with no ride, but because it does not look while walking, the time it was actually tested with no ride is about 12 of the 130 min. The missed ride is one where the person was moving at departure, and the detector took the following deceleration for a departure in the opposite direction. On Android recordings collected after the departure and arrival thresholds were fixed (15 min, 4 rides), it noticed all four within 0.7–0.9 s (2.0–3.0 s with the detector off), and accuracy went from 84.1% to 85.6%. Even “off” keeps the 5 s check after handling the phone; turning that off too raises the time called elevator with no ride to 178 s.

**Why two departure thresholds.** A lower threshold notices sooner but also takes small body movements for departures.

![Graphs of how, with a single departure threshold varied from 0 to 0.5, the time to notice (top), the counts of false alerts and misses (middle), and overall accuracy and the mean over activities (bottom) change. The dashed pink lines are the current method with two thresholds](/figures/iot-smartphone-floor-tracking/ride-threshold-tradeoff.webp)

*Figure 7. False alerts are the sum of firings with no ride and of reversed directions. In the grey range (0.17–0.49) misses and false alerts are one each; the dashed pink lines are the current method with two thresholds.*

| Departure threshold | Time to notice | Misses | False firings with no ride | Overall accuracy | Recall of standing still |
|---|---:|---:|---:|---:|---:|
| 0.05 alone | 0.6 s | 1 | 60 | 82.9% | 70.9% |
| 0.10 alone | 0.8 s | 0 | 22 | 85.1% | 80.0% |
| 0.20 alone | 1.1 s | 1 | 0 | 86.8% | 87.3% |
| **0.05 and 0.20 (now)** | **0.7 s** | 1 | 0 | **87.0%** | 87.3% |

With 0.05 alone, of the 65 false firings, 29 of the 37 with a label were during standing still. An elevator accelerates only up and down, but a person also sways sideways: the median horizontal sway in the second before firing was 0.13 m/s² for real departures and 0.58 m/s² for false ones. So the threshold is lowered to 0.05 only when the sway is below 0.2 m/s², and a found departure is reflected in the decision at once instead of waiting for probabilities to build up. Compared on the same recordings with the earlier code that used 0.20 alone, the time until the final decision appears fell from 1.7 s to 0.8 s. The sway threshold has little margin, though: raising it to 0.25 gives one false firing, and 0.3 gives six.

![For each firing, the horizontal sway in the second before it against the change in barometric height in the 3 s after it, comparing real departures with false alerts](/figures/iot-smartphone-floor-tracking/ride-false-alarm-cues.webp)

*Figure 8. Each dot is one firing. Below a sway of 0.2 m/s² there are 22 real departures and one false alert (a reversed direction during a ride). Barometric height also nearly separates them, but only after waiting 3 s.*

**What did not work.** These are attempts to tell that someone has boarded before the elevator moves, using the same kinds of signals that issue #2 proposed. The sound echo is the method the issue called “the EchoTag method from Lecture 07”, which emits a 17–21 kHz chirp and records the reflection.

| Attempt | Result |
|---|---|
| Magnetic field change when boarding | 10 right out of 13 guesses, but often missed, and accuracy unchanged |
| Magnetic field change when the doors close | No common shape |
| Sound echo | The emitted sound was not picked up by the microphone |
| Bluetooth signal strength | No values from 2.5 s after going into a pocket |

The report has no results for Wi-Fi.

### Noticing stairs and walking sooner (Dec 12)

The stairs report written before the thigh angle and the Kalman filter ([`analysis/stairs.md`](https://github.com/hanbin5/IoT/blob/main/analysis/stairs.md)) found that the classifier noticed a stair climb after a median of 2.4 s and an elevator departure after 1.8 s because it waits until the signal is clear, and proposed four improvements. ① drops the rule that calls it an elevator when the pressure changes fast while walking (when the pocket was pressed the pressure spiked, and 14% of the climbing time was mistaken for an elevator). ② adds the slow up-and-down sway and the horizontal-to-vertical ratio to the stairs decision. ③ reflects a found departure in the decision immediately. ④ lowers the elevator departure threshold only while standing quietly with no horizontal sway. ③ and ④ led to the “two thresholds” in the elevator report above.

| Same recordings, same ground truth | Then | ①③④ (code) | ①–④ |
|---|---:|---:|---:|
| Time to notice a stair climb (26, median) | 2.4 s | 2.3 s | 1.8 s |
| Climbs missed entirely | 2 | 0 | 0 |
| Times “stairs up” was called with no climb | 18 | 20 | 19 |
| Time to notice an elevator departure (20, median) | 1.8 s | 0.8 s | 0.8 s |
| Overall accuracy (11 labeled recordings) | 88.4% | 88.7% | 89.0% |

Stair times and counts were measured on 53 Android recordings (78 min) and elevator times on 20 rides in 62 recordings, and the improvements were chosen while looking at the same recordings. The price was that, of 2450 s of level Android walking, the time wrongly called “stairs down” grew from 57 s to 119 s (①③④) and 151 s (①–④). When the report was written there was no recording of climbing stairs with an iPhone in a pocket, so the iPhone barometer was imitated by delaying the Android one, and then the time to notice a climb was a poor 4.2 s. That night I uploaded two iPhone pocket stairs recordings (`fce194f`, `08464dd`) and added the thigh-angle stairs decision (`30c6e49`), which does not wait for the barometer.

Walking was fixed separately on the [`fewer-walk-features` branch (not merged)](https://github.com/hanbin5/IoT/tree/fewer-walk-features). Commit `1a6cac3` made the walking decision use only 5 of its 10 features, and according to its commit message accuracy on 14 labeled recordings went from 87.1% to 88.3%. The final report instead decides walking and standing still directly from the leg swing.

### Estimator and monitor output (the teammate's work)

The estimator README states that the attached results re-apply the estimator to the two ascending recordings that were used for calibration, and that they are not an independent accuracy measure. The two figures below are `overview.png` from those results, only reduced in size.

![Graphs of barometric height, estimated floor, and estimated activity that the teammate's offline estimator produced for the elevator ascent recording ev_up](/figures/iot-smartphone-floor-tracking/estimator-elevator-up.png)

*Figure 9. Output of the offline estimator applied to `ev_up` (Android, by elevator from floor 1 to floor 6, about 106 seconds). From the top: barometric height (the gray lines are the floor heights from `building.json`), estimated floor, and estimated activity. Five elevator segments are detected, and the floor goes up one level at 20.5, 40.0, 58.0, 76.5, and 96.5 seconds. Because this re-applies the estimator to a recording used for calibration, it is not an accuracy evaluation, and because there is no ground-truth label, I also cannot tell whether the first 4.5 seconds or so coming out as `stairs_down` is correct.*

![Graphs of barometric height, estimated floor, and estimated activity that the teammate's offline estimator produced for the stair ascent recording stair_up](/figures/iot-smartphone-floor-tracking/estimator-stairs-up.png)

*Figure 10. Output of the same estimator applied to `stair_up` (Android, by stairs from floor 1 to floor 6, about 225 seconds). Five `stairs_up` segments are detected, and the floor goes up one level at a time, from floor 2 to floor 6, at 41.0, 77.5, 120.0, 162.0, and 205.5 seconds. This recording was also used for calibration and has no labels, so it does not tell us the accuracy on independent data.*

`VALIDATION.md` of `live-monitor` states that 16 automated tests (the existing 10 plus 6 added for labeling) passed. It also states that no wireless measurement was done on a real device and that automatic synchronization of the phone's clock is outside the implementation scope. `README_ko.md` states that the display latency, measured with synthetic signals whose transition times are known (excluding the network), was reduced from the previous engine to v2 as follows: entry into level walking 2.0→1.0 seconds, entry into stair climbing 4.0→3.0 seconds, entry into an elevator 3.5→2.75 seconds, and elevator stop 5.0→2.5 seconds. The comparison table (`comparison_recorded.csv`) for the real recordings (`stair_up`, `stair_down`) has no ground-truth times, so it is a relative comparison with the previous engine, not actual latency or accuracy.

## Limitations and remaining work

The limitations the final report lists are as follows.

- **Thresholds set on the same recordings**: The SVM was trained with each recording left out, but the evaluation recordings were also consulted when setting the thresholds of the cumulative sum, the thigh angle and the Kalman filter. The fixes may help less on new recordings.
- **Little data**: There are only five recordings (27.3 min) by one person with one iPhone in Building 208, with three elevator rides. Whether the same performance holds for other people, devices or buildings is unknown.
- **Button-pressed ground truth**: Transition times are off by about a second, and the elevator boundaries were aligned with sensors, so the ground truth is not fully independent.
- **Floor accuracy not measured**: The dataset has no ground-truth floors, and the floor reference heights were measured in Building 208 and must be measured again in other buildings.
- **How the phone is carried**: Training and evaluation were limited to the front pocket. The same performance cannot be expected in the hand or a bag, where the thigh angle is not available; when the phone appears to be hand-held, the baseline's answer is used as is.
- **A cost in stairs detection speed**: For 60 s after the Kalman filter withdraws a stairs decision the height change is also checked, so real stairs entered in that window are noticed late (climbing 0.84 s → 1.07 s).
- **Pocket pressure filter**: The effect of the 80th-percentile filter against pressure spikes was not measured separately.

The repository and the other reports also leave limitations.

- **A stationary elevator**: Waiting in an elevator for it to depart counts as standing still under the label definition; the problem of telling that someone has boarded is not solved. Attempts with the magnetic field, sound and Bluetooth did not work.
- **Real-time delay**: Times to notice come from replaying recordings. The display delay with a real device connected wirelessly was not measured.
- **Unlabelled Android recordings**: The labels issue #1 asked for, for the calibration recordings and `sensor-recordings51`, are still missing.
- **The offline estimator and the iPhone barometer interval**: `analyze.py` treats a barometer interval over 1 s as a gap, but the iPhone barometer arrives about every 1.07 s.
- **Unmerged work**: The final report (`report`), the reduced walking features (`fewer-walk-features`) and the teammate's classifier experiments (`improve-activity-detection`) are not merged into `main`.

The next steps the reports list are to record new people and buildings and evaluate with the thresholds fixed, to record the floor number in every recording so that floor accuracy and the timing of floor changes can be measured, and to have a person note departure and arrival times separately and record one-floor rides and people handling the phone while standing.

## References

- [hanbin5/IoT repository](https://github.com/hanbin5/IoT) — the whole of the apps, server, estimator, monitor, and measurement data; the commits in the table above can be seen in the [commit list](https://github.com/hanbin5/IoT/commits/main).
- [Final report `report/main.pdf`, `report` branch](https://github.com/hanbin5/IoT/blob/report/report/main.pdf) — “Indoor Walking Activity and Floor Recognition Using Smartphone Sensors” (Dec 13, in Korean). How to build it is in [`report/README.md`](https://github.com/hanbin5/IoT/blob/report/report/README.md).
- [The teammate's four-page report `report2/main.pdf`, `report` branch](https://github.com/hanbin5/IoT/blob/report/report2/main.pdf)
- [How I Improved the Elevator Judgement — `main`'s `README.md`](https://github.com/hanbin5/IoT/blob/main/README.md) — the Dec 13 recomputation (PR #6)
- [`analysis/stairs.md`](https://github.com/hanbin5/IoT/blob/main/analysis/stairs.md) — noticing stairs and elevators sooner (Dec 12)
- [`analysis/thigh_live.py`](https://github.com/hanbin5/IoT/blob/main/analysis/thigh_live.py) — real-time decisions with the thigh angle and the Kalman filter
- [`fewer-walk-features` branch](https://github.com/hanbin5/IoT/tree/fewer-walk-features) — the classifier that notices walking sooner (commit `1a6cac3`)
- [Assignment analysis document `term-project-analysis.md`](https://github.com/hanbin5/IoT/blob/main/term-project-analysis.md) — a summary of the assignment requirements, and my interpretation and suggestions
- [Issue #1: The Android recordings have no labels](https://github.com/hanbin5/IoT/issues/1)
- [Issue #2: Elevator boarding detection experiment](https://github.com/hanbin5/IoT/issues/2) — the proposed experiment, the requested file formats, and the comment with the labeling criteria
- [branch `fewer-walk-features`, not merged into main](https://github.com/hanbin5/IoT/tree/fewer-walk-features) — a classifier that notices walking sooner (commit `1a6cac3`)
- De Cock: C. De Cock, W. Joseph, L. Martens, J. Trogh, D. Plets, "Multi-Floor Indoor Pedestrian Dead Reckoning with a Backtracking Particle Filter and Viterbi-Based Floor Number Detection", Sensors 21(13), 4565, 2021, [`doi:10.3390/s21134565`](https://doi.org/10.3390/s21134565). The paper the elevator report and the final report cite as prior work.
- [`estimator/README.md`](https://github.com/hanbin5/IoT/blob/main/estimator/README.md) — the offline estimator (teammate)
- [`live-monitor/README_ko.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/README_ko.md), [`LABELING_ko.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/LABELING_ko.md), [`VALIDATION.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/VALIDATION.md) — the real-time monitor, the labeling screen, and the validation record (teammate)
- [`for_android/android-app/README.md`](https://github.com/hanbin5/IoT/blob/main/for_android/android-app/README.md) — the Android collection app (teammate)
- [`ios-app/SensorCollector/Recorder.swift`](https://github.com/hanbin5/IoT/blob/main/ios-app/SensorCollector/Recorder.swift) — the iPhone sensor recording code
- [`web-sensor/server.py`](https://github.com/hanbin5/IoT/blob/main/web-sensor/server.py), [`web-sensor/export_dataset.py`](https://github.com/hanbin5/IoT/blob/main/web-sensor/export_dataset.py) — the web sensor server and the dataset export
- EchoTag: Y.-C. Tung, K. G. Shin, "EchoTag: Accurate Infrastructure-Free Indoor Location Tagging with Smartphones", MobiCom 2015, [`doi:10.1145/2789168.2790102`](https://doi.org/10.1145/2789168.2790102). I take “the EchoTag method from Lecture 07” in issue #2 to mean this paper.
- Song: W. Song, J. W. Lee, B. S. Lee, H. Schulzrinne, "Finding 9-1-1 Callers in Tall Buildings", IEEE WoWMoM 2014, [`doi:10.1109/WoWMoM.2014.6918959`](https://doi.org/10.1109/WoWMoM.2014.6918959). Cited by the final report as prior work on integrating vertical acceleration.
- Tanigawa: M. Tanigawa, H. Luinge, L. Schipper, P. Slycke, "Drift-free Dynamic Height Sensor Using MEMS IMU Aided by MEMS Pressure Sensor", WPNC 2008, [`doi:10.1109/WPNC.2008.4510374`](https://doi.org/10.1109/WPNC.2008.4510374). The basis for fusing acceleration and pressure with a Kalman filter.
- Muñoz Diaz: E. Muñoz Diaz, "Inertial Pocket Navigation System: Unaided 3D Positioning", Sensors 15(4), 9156–9178, 2015, [`doi:10.3390/s150409156`](https://doi.org/10.3390/s150409156). The basis for using a pocket phone's tilt as the thigh angle.
- Morino and Takahashi: H. Morino, C. Takahashi, "Motion State Recognition Focusing on a Person's Angle of Thigh for Supporting Evacuation Route Estimation in Disaster Relief", Sensors and Materials 33(1), 89–107, 2021, [`doi:10.18494/SAM.2021.2977`](https://doi.org/10.18494/SAM.2021.2977).
