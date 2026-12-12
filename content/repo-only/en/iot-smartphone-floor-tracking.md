---
title: "Walking Activity and Floor Recognition from Smartphone Sensors — A Collection App, a Server, and a Vertical-Acceleration Elevator Detector"
dek: "In a team project that tracks walking, stairs, elevator use and the current floor inside a building using only smartphone sensors, I summarize the collection app and server I built, and a vertical-acceleration detector that cut the median time to notice an elevator departure from 2.9 s to 1.8 s. The numbers were measured on the recordings used to set its thresholds, so they must be rechecked on new recordings."
date: 2026-12-12T09:06:00+09:00
category: "Log"
readtime: "13 min read"
tags:
  - iot-floor-tracking
  - smartphone-sensing
  - ios
publish: true
---

> [!tldr] At a glance
> - **The task**: Using only smartphone sensors (accelerometer, gyroscope, magnetometer, barometer), track four walking activities (walking, going up stairs, going down stairs, elevator) and the current floor inside a building. It is a two-person team project that started in November 2026 and is still in progress.
> - **What I did**: I built the iPhone sensor collection app and a web sensor server, and reworked the app so that it can record without a server and keep segment labels and the carry position (local-first). I uploaded nine iPhone recordings made with this app to the team's `estimator/measurement/`. On December 12 I took on the detector that finds elevator departures and arrivals from vertical acceleration (`Ride`) and its evaluation, the elevator label definition, the departure-threshold analysis, and the stairs analysis. A teammate built the Android app, the offline estimator, the real-time `live-monitor`, and the walking/idle classification study.
> - **Results**: Adding this detector to the elevator judgement, which was late because it relied on barometric pressure, cut the median time to notice a departure from 2.9 s to 1.8 s (20 rides) and to notice an arrival from 3.5 s to 0.4 s (18 rides). Overall accuracy on 11 labeled recordings went from 87.6% to 88.4%.
> - **Limits**: The thresholds were tuned on the recordings that were then scored, and the ground-truth times were set from the same accelerometer, so this is not an independent validation and must be rechecked on new recordings. Only 3 of the recordings in the accuracy comparison contain elevators (5 rides). Numbers from different sets of recordings are kept apart and not mixed.

## Background and goals

This project is a team assignment for the course **Convergent IoT Project Design**. According to Part 1 of the document where I organized the assignment guidelines (`term-project-analysis.md`), the requirements are to classify the user's activity into four classes (walking, going up stairs, going down stairs, and using an elevator) and to track the current floor inside a building. The allowed assumptions are that the phone is always in a pocket or held fixed in the hand, that the user walks slowly, and that the user starts on floor 1 by pressing a button in the app. No separate infrastructure may be used, but existing Wi-Fi routers may. The target building is Building 208.

Part 2 of the same document says that it contains my own interpretation and suggestions that are not in the original assignment text, and it lists the difficulties as follows.

- The four classes do not include "standing still", so an `idle` state has to be added internally.
- Stairs have a step signal and elevators do not. Air pressure changes in both, but it changes faster in an elevator, and vertical acceleration appears at departure and at stop. Inside an elevator, which is a metal box, the magnetic field magnitude fluctuates and Wi-Fi tends to weaken, the document noted.
- The floor is determined by adding the relative altitude to the reference pressure of the starting floor. It estimated the pressure difference per floor at about 0.35–0.5 hPa (about 0.12 hPa/m).
- The hard cases it named are telling apart waiting for an elevator from boarding it, and confusing `idle` with `elevator`.

Issue #2 explains that while one is in an elevator waiting for it to depart, the sensor values are the same as when standing still, so the elevator is the class that real-time estimation gets wrong most often. A teammate's estimator README also says that standing still inside a stopped elevator cannot be told apart and is treated as `stationary`. However, the issue's explanation is an observation, and it does not give numbers such as per-class error rates. The December 12 report deals, with numbers, with a different problem: the barometric pressure arrives late, so the departure and arrival of an elevator are noticed late. I summarize it in the Results section.

## Project and team

This is a two-person team assignment. The code is in the public repository `hanbin5/IoT`, which has the branch `main`, two branches that have not been merged into it (`elevator-report` and `fewer-walk-features`), and no PRs. So I divided the roles using only commit authors and issue authors. All dates are in Korea Standard Time (KST).

| Area | Location | Owner | Evidence |
|---|---|---|---|
| Assignment analysis document | `term-project-analysis.md` | Me | Commit `1899868` (11/11) |
| iOS sensor collection app | `ios-app/` | Me | `1899868`, `3a16a58` (11/23) |
| Web sensor server, recording summaries, dataset export | `web-sensor/` | Me | `1899868`, `3a16a58`, `716b816` (11/25) |
| Nine iPhone recordings | `estimator/measurement/` | Me | `716b816`, `8292647` (12/10) |
| Two iPhone pocket recordings | `estimator/measurement/` | Me | `843f006`, `fce194f` (12/12) |
| Elevator-judgement report (the `Ride` detector, label definition, threshold analysis) and its code | branch `elevator-report` | Me | `05db8d8`, `04c312b` (12/12) |
| Real-time classifier, benchmark, stairs and elevator report | `analysis/` (`main`) | Me | `a7f3493`, `944c4bf`, `25e4c2e`, `864a008` (12/12) |
| Classifier that notices walking sooner | branch `fewer-walk-features` | Me | `1a6cac3` (12/12) |
| Report that the Android recordings have no labels; proposal for the elevator boarding detection experiment | Issues #1, #2 | Me | Issue author (12/12) |
| Android app | `for_android/` | A teammate | `d0cf3ba` (11/18), `f946fb2` (11/30) |
| Offline rule-based estimator | `estimator/` | A teammate | `9cd376f` (11/25) |
| Real-time `live-monitor` and labeling screen | `live-monitor/` | A teammate | `0bf89f8` (12/11), `0721daa` (12/12) |
| Android recordings | `estimator/measurement/` | A teammate | `9cd376f`, `0bf89f8`, `5b9d8ff`, `26a0f34` |
| Walking/idle classification study | `analysis_walk-idle/` | A teammate | `f7ff017` (12/12) |

Because this split is based on commit authorship, it cannot show how we actually collaborated, and I summarize the teammate's work only as much as needed in the Approach section.

## Approach

### Sensors and data format

The recorded signals are acceleration, gyroscope, gravity, magnetic field, orientation (quaternion), and barometric pressure. The iPhone app receives CoreMotion device motion at 100 Hz (reference frame `xArbitraryCorrectedZVertical`) and pressure from `CMAltimeter` about once per second. A commit message gives the pressure interval as about 1.07 seconds. Acceleration is stored in m/s² by multiplying the user acceleration (gravity removed) by 9.80665, and the magnetic field is stored as the calibrated value in µT. Timestamps are converted from time elapsed since device boot to epoch nanoseconds, so that the time unit matches the Android recordings.

| File | Contents | Current status |
|---|---|---|
| `motion.csv` | `time` (epoch ns), `acc_*`, `grav_*`, `gyro_*`, `mag_*` (µT), `mag_accuracy`, `quat_*` | In all recordings |
| `barometer.csv` | `time`, `pressure_hpa`, `rel_alt_m` | In all recordings |
| `label.csv` | `time,label` — `walk`, `idle`, `stairs_up`, `stairs_down`, `elevator_up`, `elevator_down` | Only in recordings that have labels |
| `meta.json` | Recording information such as start time, duration, and carry position | In every recording |
| `event.csv` | `time,event` — `boarded`, `door_closed`, `exited` | Only in one of the 12/12 iPhone pocket recordings (requested in issue #2) |
| `echo.csv`, `sound.csv` | Summary of the sound reflected from a 17–21 kHz chirp; loudness per frequency band | Only in four recordings from 12/12 (two Android, two iPhone) |
| `wifi.csv` | `time,ap,rssi,frequency` | Only in two Android recordings from 12/12 |
| `ble.csv`, `ble_device.csv` | Bluetooth signal strength records | Only in the two iPhone pocket recordings from 12/12 |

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
```

The teammate's **offline estimator** (`estimator/analyze.py`) is a rule-based program that reads only `motion.csv` and `barometer.csv`. Every 0.5 seconds it outputs one of `stationary`, `walking`, `stairs_up`, `stairs_down`, and `elevator` (with direction), together with the floor. It computes the barometric height with a 1-second median filter and a robust slope over a window of about 6 seconds, and it detects steps from the 0.5–8 Hz component of the acceleration along the gravity direction. The floor changes by hysteresis: it switches when the height stays within 0.75 m of a level in the height table in `building.json` (0, 3.6255, 7.0293, 10.5179, 14.0204, and 17.7285 m relative to floor 1, covering only floors 1–6 of this building) for about 2 seconds. The height table was calibrated with two recordings, `stair_up` and `ev_up`. The starting floor has to be specified by the user, and because the estimator needs future data, it cannot be used on real-time input.

**`live-monitor/`** is a server that receives sensor data in real time and determines the activity and the floor causally. With Python 3.10 or later and no extra installation, starting `server.py` receives sensor data at `/app`, serves the state at `/api/state`, and stores data in SQLite. A new measurement must start on floor 1, and the reference is set automatically once 3 stable seconds are secured after the phone is put in the pocket. In v2, the output interval was reduced from 0.5 seconds to 0.25 seconds, and a screen (`LABELING_ko.md`) was added where, in a laptop browser, action labels are attached with the 1–6 keys and `label.csv` and the sensor data are exported as a ZIP.

### Privacy handling

The handling described in the repository and the issues is as follows (the iOS app's use of the location permission is described in the iPhone app section above).

- `export_dataset.py` removes `deviceId` from `meta.json` when iPhone recordings are put into the repository. The server by default listens only on a local address, and `web-sensor/data/` is excluded from Git.
- For the sound recording in issue #2, the request was to save no audio files and keep only computed values. The analysis document also noted that a microphone can record nearby conversations, which is a privacy concern.
- For the Wi-Fi recording in issue #2, the request was to leave out the SSID and BSSID, because the repository is public, and to write a number that is used only within a recording (`ap`) instead.

## Results

This section covers, in turn, the status of the collected data, the output of the teammate's estimator and monitor, and the numbers measured on December 12 for the elevator detector and for stairs and walking. The reports use different sets of recordings (for example, the 11 labeled recordings add up to 18.3 minutes in one report and 18.9 minutes in the other), so the numbers are not mixed and are given separately for each set.

### Collected data

As of the night of December 12, `estimator/measurement/` has 20 items.

| Category | Recordings | `label.csv` | Labeled elevator trips |
|---|---|---|---|
| iPhone app recordings (11/24–11/30, all `hand_front`) | 9 | Yes | 4 |
| iPhone app pocket recordings (12/12, `pocket_front`) | 2 | Yes | 2 (per the 12/12 report; none in the stairs recording) |
| Android 12/12 recordings | 4 | Yes | 3 |
| Android for calibration (`ev_up`, `ev_down`, `stair_up`, `stair_down`) | 4 | No | – |
| Android `sensor-recordings51` | 51 folders | No | – |

The iPhone recordings are 5 from November 24, 1 from November 29, and 3 from November 30, and a commit message says that the November 24 recordings were made holding the phone in the hand in Building 208. Four of the folders in `sensor-recordings51` are byte-for-byte identical to the four calibration recordings, so there are 47 new recordings; this number comes from issue #1, which I filed. Issue #1 reports that these recordings have no `label.csv`, so accuracy cannot be evaluated, and it asked the teammate for a `label.csv` (`time,label`, epoch ns). For reference I also attached a table of scenarios that I estimated by applying rules to whether steps are present and to the slope of the barometric altitude. The issue states explicitly that this table is not ground truth and must not be used for evaluation, and the elevator trips in that table are 8 trips in 7 recordings.

At the time I wrote issue #2, the labeled elevator trips were only 1 from Android and 4 from iPhone. On the same day, two more Android recordings (1 trip each) were uploaded, which makes 7 trips by `label.csv`. After that, two iPhone pocket recordings were uploaded. One (`843f006`) has 2 elevator trips according to the December 12 report (its `label.csv` also has an `elevator_up` segment of about 4.5 seconds at the very start, which the report does not count as a trip), and these 2 are not among the 7 above. The other (`fce194f`) is a stairs recording uploaded that night; according to its commit message it lasts 8 min 29 s and has 5 stair climbs and 3 descents, labeled together with the walking in between. No analysis in the repository uses this recording yet.

### Estimator and monitor output (the teammate's work)

The estimator README states that the attached results re-apply the estimator to the two ascending recordings that were used for calibration, and that they are not an independent accuracy measure. The two figures below are `overview.png` from those results, only reduced in size.

![Graphs of barometric height, estimated floor, and estimated activity that the teammate's offline estimator produced for the elevator ascent recording ev_up](/figures/iot-smartphone-floor-tracking/estimator-elevator-up.png)

*Figure 1. Output of the offline estimator applied to `ev_up` (Android, by elevator from floor 1 to floor 6, about 106 seconds). From the top: barometric height (the gray lines are the floor heights from `building.json`), estimated floor, and estimated activity. Five elevator segments are detected, and the floor goes up one level at 20.5, 40.0, 58.0, 76.5, and 96.5 seconds. Because this re-applies the estimator to a recording used for calibration, it is not an accuracy evaluation, and because there is no ground-truth label, I also cannot tell whether the first 4.5 seconds or so coming out as `stairs_down` is correct.*

![Graphs of barometric height, estimated floor, and estimated activity that the teammate's offline estimator produced for the stair ascent recording stair_up](/figures/iot-smartphone-floor-tracking/estimator-stairs-up.png)

*Figure 2. Output of the same estimator applied to `stair_up` (Android, by stairs from floor 1 to floor 6, about 225 seconds). Five `stairs_up` segments are detected, and the floor goes up one level at a time, from floor 2 to floor 6, at 41.0, 77.5, 120.0, 162.0, and 205.5 seconds. This recording was also used for calibration and has no labels, so it does not tell us the accuracy on independent data.*

`VALIDATION.md` of `live-monitor` states that 16 automated tests (the existing 10 plus 6 added for labeling) passed. It also states that no wireless measurement was done on a real device and that automatic synchronization of the phone's clock is outside the implementation scope. `README_ko.md` states that the display latency, measured with synthetic signals whose transition times are known (excluding the network), was reduced from the previous engine to v2 as follows: entry into level walking 2.0→1.0 seconds, entry into stair climbing 4.0→3.0 seconds, entry into an elevator 3.5→2.75 seconds, and elevator stop 5.0→2.5 seconds. The comparison table (`comparison_recorded.csv`) for the real recordings (`stair_up`, `stair_down`) has no ground-truth times, so it is a relative comparison with the previous engine, not actual latency or accuracy.

### Detecting Elevator Rides Sooner: a Vertical-Acceleration Detector (Dec 12)

This summarizes the report I wrote on December 12, “How I Improved the Elevator Judgement” (원문: “엘리베이터 판단을 어떻게 개선했나”). The report and its code (`analysis/realtime.py`) are on the [branch `elevator-report`, not merged into main](https://github.com/hanbin5/IoT/blob/04c312b9100f82393dde5ad93442d93585bbb532/README.md).

The existing classifier noticed elevators mainly through barometric pressure, and pressure arrives late. The height computed from pressure lags the actual height by a median of 1.4 s on the iPhone and 0.6 s on Android, and the iPhone delivers pressure only once per 1.07 s. On top of that comes the time needed to confirm that the change is a ride and not noise, and after the elevator stops the pressure still lags, so the classifier keeps saying “elevator” for a while.

![Graphs overlaying the actual height from acceleration and the barometric height for one elevator ride on an iPhone (left) and on Android (right). The bars below show the actual ride time and the time the existing classifier called elevator, which notices both the departure and the arrival late](/figures/iot-smartphone-floor-tracking/ride-barometer-vs-actual.webp)

*Figure 3. Height during one ride each (iPhone on the left, Android on the right). The actual height is the vertical acceleration integrated twice, with the total height change scaled to the barometer. In these two rides the existing classifier noticed the departure 2.3 s and 3.0 s late and the arrival 3.3 s and 4.9 s late. The labels inside the figure are in Korean.*

Overlaying the 20 rides found in 62 recordings (88 minutes) shows that at departure the elevator accelerates in one direction at about 0.5 m/s² for 2.4–3.5 s, and at the stop it accelerates in the opposite direction. A person standing still can hardly accelerate in one direction for more than 2 s, so this is a cue that does not have to wait for the pressure. As prior work that finds elevators from the shape of the acceleration, the report cites [De Cock et al. (2021)](https://doi.org/10.3390/s21134565).

![Graph of the vertical acceleration of 20 elevator rides aligned at the departure time (left) and the arrival time (right). Shortly after departure it is around +0.5 m/s², and shortly before arrival around −0.5 m/s², with a similar shape in every ride](/figures/iot-smartphone-floor-tracking/ride-acceleration.webp)

*Figure 4. Vertical acceleration with gravity removed; the direction of travel is positive. The left panel shows the 20 rides aligned at departure and the right panel the 19 rides aligned at arrival; each thin line is one ride and the thick line is the median. The labels inside the figure are in Korean.*

#### Method

The `Ride` detector is a two-sided CUSUM (cumulative sum). Think of a bucket that keeps filling while the elevator accelerates and leaks away small shakes; when the water passes a line, the ride is taken to have started. The phone's acceleration is projected onto the direction of gravity to get the upward acceleration, and the usual mean is subtracted to get x(k). Accelerations smaller than 0.15 m/s² (the reference drift) are not accumulated, and the upward side (S↑) and the downward side (S↓) are accumulated separately. k is the sample index and Δt is the sample interval.

```text
S↑(k) = max(0, S↑(k-1) + ( x(k) - 0.15) · Δt)
S↓(k) = max(0, S↓(k-1) + (-x(k) - 0.15) · Δt)
```

- Departure: when one side exceeds 0.2 m/s, the ride has started, and the side that exceeded it gives the direction of travel.
- Arrival: when the opposite side exceeds 0.4 m/s and the acceleration settles, the elevator has arrived. The 2 s after that are treated as the door opening and still counted as elevator.
- While walking, the detector does not look for departures.
- If the barometric height has not changed within 5 s, the departure is cancelled.

![Graph stacking, on one time axis, the vertical acceleration of a ride up in an elevator recorded with an iPhone in hand, the accumulated values with the departure and arrival thresholds, the barometric height, and the ground truth together with the judgement with the detector off and on. Solid black lines mark the actual departure and arrival, and dashed pink lines mark the moments the detector noticed them](/figures/iot-smartphone-floor-tracking/ride-gt-vs-prediction.webp)

*Figure 5. A recording of going up in an elevator with the iPhone in hand. The solid black lines (GT, ground truth) are the actual departure and arrival, and the dashed pink lines (labeled “model prediction” in the figure) are the moments the detector noticed them, 1.1 s after the departure and 0.1 s after the arrival. The bottom rows are the ground truth (GT), the judgement with the detector off (끔), and the judgement with it on (켬). The labels inside the figure are in Korean.*

#### Label Definition

I define an elevator as the time from departure to arrival plus the 2 s while the door opens. Waiting inside the stopped elevator is hard to tell apart from standing in a hallway using sensors, so I label it “still” (정지). The actual departure and arrival times were set after looking at the whole recording, using pressure and acceleration; they are not used in the real-time judgement, and the labeling-criteria comment in issue #2 uses the same definition. Changing the definition changes the ground truth, so accuracies from before and after the change cannot be compared directly. With the detector on and the classifier retrained for each definition, elevator recall was 73.5% with the labels exactly as pressed during recording and 89.3% with the current definition; the difference comes from the definition, not from the detector.

#### Results

The analyses use different recordings, so I report three separate sets and do not mix their numbers.

First, the classification comparison. On the 11 recordings that had labels when the report was written (18.3 minutes), I left one recording out, trained on the other ten, and scored on the one left out.

| The same 11 recordings | Detector off | Detector on |
|---|---:|---:|
| Overall accuracy | 87.6% | 88.4% |
| Mean over classes | 86.6% | 88.6% |
| Elevator recall | 84.3% | 89.3% |
| Still recall | 86.3% | 91.2% |
| Precision of “elevator” | 75.8% | 90.3% |

Walking and stairs are unchanged. Only 3 of these recordings (5 rides) contain elevators, so the size of the effect cannot be generalized.

Second, the timing analysis of the detector. On the 20 rides in 62 recordings (88 minutes), I compared the detector off and on against the same ground truth. The median time to notice a departure went from 2.9 s to 1.8 s (20 rides), and the time to notice an arrival from 3.5 s to 0.4 s (18 rides). For the arrival I left out one ride whose ground-truth arrival time was about 3 s off and one ride that ended before the arrival was noticed. The detector alone found 19 of the 20 rides. The one miss was a ride where the person was already moving at departure; the detector mistook the deceleration that followed for a departure in the opposite direction.

Third, false alerts. The detector never raised an alert when there was no ride, but because it does not look for departures while walking, only about 5 of the 88 minutes actually tested this. On one more recording that was not used for training, an iPhone pocket recording (5 min 50 s), the detector found both rides, and accuracy went from 73.2% to 74.8%.

These numbers are not an independent validation. I scored them on the recordings that I used to set the departure threshold, and the ground-truth times were also set from the same accelerometer. They must be checked again on new recordings and with other people, phones and buildings.

#### Lowering the Departure Threshold

A lower threshold notices a ride sooner, but it also treats small shakes of the body as a departure. I swept it from 0 to 0.5 in steps of 0.01.

![Graph with three stacked panels showing, as the departure threshold goes from 0 to 0.5, the time the detector needs to notice a departure (top), the counts of false alerts and misses (middle), and overall accuracy and the mean over classes (bottom). The thresholds 0.1, 0.2 (now) and 0.3 (previous) and the range 0.17–0.41 are marked](/figures/iot-smartphone-floor-tracking/ride-threshold-tradeoff.webp)

*Figure 6. How the time to notice, the number of errors and the score change with the departure threshold. False alerts are the alerts raised when there was no ride plus the alerts with the wrong direction, and the grey band is the range where false alerts and misses stay at one each. The labels inside the figure are in Korean.*

| Departure threshold | 0.10 | 0.20 (now) | 0.30 (previous) |
|---|---:|---:|---:|
| Time for the detector to notice | 0.8 s | 1.1 s | 1.4 s |
| Misses | 0 | 1 | 1 |
| False alerts with no ride | 15 | 0 | 0 |
| Overall accuracy | 85.2% | 88.4% | 88.4% |
| Still recall | 63.7% | 91.2% | 91.2% |

From 0.17 to 0.41 the error counts are the same and a higher value only makes the detector slower, so I lowered the threshold from 0.3 to 0.2. A threshold of 0.1 is 0.3 s faster but raises 15 false alerts when there was no ride. These values were also measured on the same recordings, so the limits above apply as they are. The time in the table is the detector's alone: of the 1.8 s above, 1.1 s is this time, and about 0.6 s is the wait for the detected departure to be reflected in the displayed judgement (stairs report, section 3).

Of the 15 false alerts at 0.1, the 6 that fell in segments with hand-pressed labels were all in “still” segments. An elevator accelerates only up and down, but a person also sways sideways: the median horizontal shake in the second before an alert was 0.09 m/s² for real departures and 0.64 m/s² for false alerts. Lowering the threshold to 0.1 only while the horizontal shake is below 0.3 m/s² noticed the departure in 0.8 s with no alert when there was no ride, but 0.3 was also chosen by looking at the same recordings, so it is unvalidated, and it is not in this report's code. Testing it on new recordings of standing and handling the phone is the report's next step; a variant of this idea went into the code on `main` as ④ of the stairs report below.

#### What Did Not Work

These are attempts to tell that someone has boarded before the elevator moves. They are the same kinds of signals that issue #2 proposed; the sound echo is what the issue called “the EchoTag method from Lecture 07” (원문: “Lecture 07의 EchoTag 방식”), which emits a 17–21 kHz chirp and records the reflected sound.

| Attempt | Result |
|---|---|
| Magnetic field change at boarding | 5 of 6 estimates were right, but it often missed, and accuracy was unchanged |
| Magnetic field change when the door closes | No common shape |
| Sound echo | The emitted sound was not captured by the microphone |
| Bluetooth signal strength | No values after 2.5 s in a pocket |

The report has no result for Wi-Fi.

### Noticing Stairs and Walking Sooner (Dec 12)

The stairs report I wrote the same day ([`analysis/stairs.md`, `main` at commit `864a008`](https://github.com/hanbin5/IoT/blob/864a008/analysis/stairs.md)) says the classifier notices a stair climb after a median of 2.4 s, and an elevator departure after 1.8 s, because it waits until the signal is clear. It proposes four improvements. ① drops the rule that calls it an elevator when the pressure changes fast while walking (when the pocket was pressed the pressure spiked, and 14% of the climbing time was mistaken for an elevator). ② adds the slow up-and-down sway and the horizontal-to-vertical ratio to the stairs judgement. ③ reflects a detected departure in the displayed judgement immediately. ④ lowers the elevator departure threshold to 0.05 m/s only while standing quietly with no horizontal shaking. ①, ③ and ④ are in `realtime.py`; ② is not yet.

| Same recordings, same ground truth | Now | ①③④ (code) | ①–④ |
|---|---:|---:|---:|
| Time to notice a stair climb (26 climbs, median) | 2.4 s | 2.3 s | 1.8 s |
| Climbs never noticed (left out of the median) | 2 | 0 | 0 |
| Times “stair climbing” was said when not climbing | 18 | 20 | 19 |
| Time to notice an elevator departure (20 rides, median) | 1.8 s | 0.8 s | 0.8 s |
| Departures alerted with no ride | 0 | 0 | 0 |
| Overall accuracy (11 labeled recordings) | 88.4% | 88.7% | 89.0% |

“Now” is the state before the improvements, and its elevator departure of 1.8 s and its accuracy of 88.4% are the same as “detector on” in the previous section. In ①–④, ② adds both sway cues and is trained on the labeled recordings. The accuracy is leave-one-recording-out on the 11 labeled recordings (18.9 minutes). Their length is written differently from the 11 recordings of the previous section (18.3 minutes), so I do not compare the two sets with each other. The stair times and counts were measured on 53 Android recordings (78 minutes; most have no labels, so the start and end of each climb were set from the pressure of the whole recording), and the elevator times on the 20 rides in 62 recordings. I chose the improvements by looking at the same recordings.

There are downsides too. On Android level ground (2450 s), the time wrongly called “stairs down” rises from 57 s to 119 s with ①③④ and to 151 s with ①–④, and the time to notice the end of a stair climb slows from 4.1 s to 4.4 s and 4.5 s. ④ can be fooled when the body moves only up and down, as in slowly sitting down and standing up, and then it takes about 5 s to cancel.

Some things are not confirmed yet. When the report was written there was no recording of climbing stairs with an iPhone in a pocket, so I imitated it by delaying the pressure of Android pocket recordings as on an iPhone. Then the time to notice a climb is 4.2 s now (4 climbs are never noticed), and with ① and the horizontal-to-vertical ratio trained on the pocket recordings it is 2.9 s (false alarms rise from 17 to 19). Nine of the 11 labeled recordings are hand-held iPhone, so training on them leaves it at 4.2 s even with the ratio added.

On 3 additional recordings (10.2 minutes), the time to notice an elevator departure got faster in all four rides, from 1.5–2.0 s to 0.7–1.1 s, with no alerts when there was no ride, and accuracy went from 78.0% to 78.8% (①–④) and 78.6% (①③④). However, the two Android recordings were opened for the first time after the thresholds were set, whereas for the one iPhone recording I had seen the results while setting them, and there are no stairs in these recordings. A new problem also appeared: the classifier called 99 s of 358 s of walking “still” (67 s of 220 s on the pocket iPhone recording alone), and the improvements do not fix this. The report says this may be because most of the labeled training recordings were held in the hand.

Walking is fixed separately on the [`fewer-walk-features` branch (not merged into main)](https://github.com/hanbin5/IoT/tree/fewer-walk-features). Commit `1a6cac3` changed the walking judgement to use only 5 of its 10 features (the size of the 1 s shake and four frequency bands). According to its commit message, on 14 labeled recordings accuracy went from 87.1% to 88.3% and still recall from 85% to 88%, while the elevator and stair-climb results are unchanged. In exchange, the time that level ground was judged “stairs down” grew from 137 s to 155 s out of 2661 s. These 14 recordings are a different set from the 11 above, so I do not compare the numbers.

### What has not been observed yet

- Per-class precision, recall and F1, and floor accuracy, of the four-way activity classification. The analysis document proposed them as the evaluation method, but the reports discussed in this post give only overall accuracy, the mean over classes, recall for elevator and still, and precision for elevator; there is no F1 or floor accuracy.
- Accuracy on independent data. The estimator's outputs re-apply it to recordings that were used for calibration, and the detector's numbers were measured on the recordings used to set its thresholds. I checked only 3 additional recordings (10.2 minutes), and for the one iPhone recording among them I had seen the results while setting the thresholds.
- Real-time latency with a real device connected wirelessly. There are only synthetic signals and a comparison on recordings that have no ground-truth times.
- Whether the moment of boarding an elevator can be told before it moves. The magnetic field got 5 of 6 estimates right but often missed, and accuracy was unchanged; the magnetic change when the door closes, the sound echo and Bluetooth did not work, and the report has no result for Wi-Fi.
- Telling apart the time spent waiting inside an elevator, and the stairs judgement with the iPhone in a pocket. For the former, the December 12 label definition only relabeled the time waiting inside the elevator as “still” instead of elevator, and the boarding detection problem is not solved. For the latter, a pocket stairs recording (`fce194f`) has been uploaded, but no analysis uses it yet.

## Limitations and remaining work

The limitations written in the repository and the issues are as follows.

- **One building, floors 1–6**: `building.json` is fitted only to floors 1–6 of this building, and there is no long-term drift correction. The README lists barometric drift, doors opening and closing, and the motion of first handling the phone as sources of error.
- **Standing in an elevator**: Staying still inside an elevator is treated as `stationary`, so it is not distinguished. The December 12 label definition only relabeled the time waiting inside the elevator as “still” instead of elevator, and the boarding detection problem is not solved.
- **Carry position**: The app can record seven positions, but the labeled iPhone recordings are only nine `hand_front` and two `pocket_front`.
- **Lack of labels**: The four Android calibration recordings and the 51 folders have no labels. There are 7 labeled elevator trips by `label.csv`, plus 2 more in the iPhone pocket recording, and only 3 of the 11 recordings used in the accuracy comparison contain elevators.
- **iPhone recordings and the estimator**: iPhone pressure arrives about every 1.07 seconds, but `analyze.py` treats a pressure interval of more than 1 second as a gap. The November 25 commit message says that iPhone recordings are rejected until this criterion is raised, and the same criterion remains in `analyze.py` at the time of writing.
- **Start condition of the live monitor**: Issue #2 states that for the two recordings from December 12, the pressure changes while the phone is being put in the pocket during the 3 seconds at the start, so setting the start reference fails.
- **Constraints per signal**: An iPhone cannot read Wi-Fi strength in an ordinary app, the magnetic field varies a lot by location, and Android Wi-Fi scanning has a limit on the number of scans and differs by device.

The limitations written in the elevator and stairs reports are as follows.

- The thresholds were set and the scores computed on the same recordings. The ground-truth times were also set from sensors (acceleration and pressure for elevators, pressure for stairs), and one ride whose ground-truth arrival was about 3 s off was left out of the comparison.
- There are few people, phones and buildings. The stairs report says its data were collected in Building 208 with two kinds of phones.
- The time tested with no ride is short. For the elevator detector it is about 5 of 88 minutes, and in the stairs report the time spent standing quietly is 1.7 minutes in the first recordings and 1.1 minutes in the additional recordings.
- The existing classifier called “elevator” for about 6 minutes in total across the 62 recordings when there was no ride, and the detector does not fix this. In the additional recordings it often missed walking (99 s of 358 s were judged “still”).
- The detector missed the ride in which the person was moving at departure, and that ride stays at 2.4 s in the stairs report as well. There are no data for walking inside a moving elevator.
- ④ can be fooled when the body moves only up and down, as in slowly sitting down and standing up, and ② is not yet in the code.

The remaining work is limited to the next steps written in the reports and the scope of issues #1 and #2 (as of December 12).

- Issue #1: I have asked the teammate for `label.csv` files for the Android calibration recordings and for `sensor-recordings51`.
- Issue #2: Make about 10 elevator recordings (half going up and half going down, including single-floor trips and cases without boarding) with the `event.csv` buttons and the sound and Wi-Fi recording. In the report, sound and Bluetooth did not work and Wi-Fi has no result. According to the issue, the iPhone-side code will be uploaded after it is tested on a real device, but it is not in the repository yet.
- Elevator report: fix the thresholds and score them on new recordings; write down the departure and arrival times separately by hand; record other people and carry positions, including single-floor trips; test the horizontal-shake condition with recordings of standing and handling the phone.
- Stairs report: record about 10 climbs and 10 descents with the iPhone in the pocket, with level walking in between (including standing still in front of or inside an elevator, leaning, and slowly sitting down and standing up), and retrain on those recordings. Add the ratio from ②, and fit the walking judgement to the pocket. The pocket stairs recording (`fce194f`) has been uploaded, but no analysis uses it yet.

## References

- [hanbin5/IoT repository](https://github.com/hanbin5/IoT) — the whole of the apps, server, estimator, monitor, and measurement data; the commits in the table above can be seen in the [commit list](https://github.com/hanbin5/IoT/commits/main).
- [Assignment analysis document `term-project-analysis.md`](https://github.com/hanbin5/IoT/blob/main/term-project-analysis.md) — a summary of the assignment requirements, and my interpretation and suggestions
- [Issue #1: The Android recordings have no labels](https://github.com/hanbin5/IoT/issues/1)
- [Issue #2: Elevator boarding detection experiment](https://github.com/hanbin5/IoT/issues/2) — the proposed experiment, the requested file formats, and the comment with the labeling criteria
- [How I Improved the Elevator Judgement — branch `elevator-report`, not merged into main](https://github.com/hanbin5/IoT/blob/04c312b9100f82393dde5ad93442d93585bbb532/README.md) — the December 12 report (commit `04c312b`; the title is in Korean, “엘리베이터 판단을 어떻게 개선했나”)
- [`analysis/stairs.md`, `main` at commit `864a008`](https://github.com/hanbin5/IoT/blob/864a008/analysis/stairs.md) — how to notice stairs and elevators sooner
- [branch `fewer-walk-features`, not merged into main](https://github.com/hanbin5/IoT/tree/fewer-walk-features) — a classifier that notices walking sooner (commit `1a6cac3`)
- De Cock: C. De Cock, W. Joseph, L. Martens, J. Trogh, D. Plets, "Multi-Floor Indoor Pedestrian Dead Reckoning with a Backtracking Particle Filter and Viterbi-Based Floor Number Detection", Sensors 21(13), 4565, 2021, [`doi:10.3390/s21134565`](https://doi.org/10.3390/s21134565). The paper the elevator report cites as prior work.
- [`estimator/README.md`](https://github.com/hanbin5/IoT/blob/main/estimator/README.md) — the offline estimator (teammate)
- [`live-monitor/README_ko.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/README_ko.md), [`LABELING_ko.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/LABELING_ko.md), [`VALIDATION.md`](https://github.com/hanbin5/IoT/blob/main/live-monitor/VALIDATION.md) — the real-time monitor, the labeling screen, and the validation record (teammate)
- [`for_android/android-app/README.md`](https://github.com/hanbin5/IoT/blob/main/for_android/android-app/README.md) — the Android collection app (teammate)
- [`ios-app/SensorCollector/Recorder.swift`](https://github.com/hanbin5/IoT/blob/main/ios-app/SensorCollector/Recorder.swift) — the iPhone sensor recording code
- [`web-sensor/server.py`](https://github.com/hanbin5/IoT/blob/main/web-sensor/server.py), [`web-sensor/export_dataset.py`](https://github.com/hanbin5/IoT/blob/main/web-sensor/export_dataset.py) — the web sensor server and the dataset export
- EchoTag: Y.-C. Tung, K. G. Shin, "EchoTag: Accurate Infrastructure-Free Indoor Location Tagging with Smartphones", MobiCom 2015, [`doi:10.1145/2789168.2790102`](https://doi.org/10.1145/2789168.2790102). I take “the EchoTag method from Lecture 07” in issue #2 to mean this paper.
