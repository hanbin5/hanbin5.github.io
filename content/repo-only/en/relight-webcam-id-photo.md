---
title: "A Webcam ID-Photo App: Real-Time Relighting and Background Separation"
dek: "The structure of relight, a four-person team project that turns webcam video into résumé and ID photos, and the measurement results and limits of the background separation I implemented (FBA with an automatic trimap, and a MODNet comparison path)."
date: 2026-12-12T09:05:00+09:00
category: "Log"
readtime: "12 min read"
tags:
  - relight
  - background-matting
  - computer-vision
publish: true
---

> [!tldr] At a glance
> **relight** is a desktop app, built by a four-person team, that turns webcam video into résumé photos (3×4 cm), student/employee ID photos (3.5×4.5 cm), and profile photos. It evens out the lighting using a face mesh (relighting), replaces the background, and checks seven rules before the shutter.
> I implemented the first end-to-end prototype based on the plan and the background separation (Module B), and later added a mode that feeds an automatic trimap into pretrained FBA matting, a MODNet comparison path, and an asynchronous snapshot approach.
> In an offscreen measurement, the path with FBA took 273.1 ms per frame (3.66 fps), which fell short of this repository's real-time bar of 24 fps. The 12-photo experiment has no ground-truth masks, so I make no claim about accuracy.

## Background and goals

The plan observes that photos taken at home usually fail because of the light. The room's lighting is overhead and the window lets light in from one side, so shadows remain on the face. Studios solve this with lighting and retouching, and AI profile apps solve it by regenerating the face; relight chose to **fix the light itself without regenerating the face**. The plan does not claim that the result looks better than an AI profile; it states as its goal a photo whose face is unchanged and lit evenly.

The scope was also set in the plan. A photo that has gone through relighting and background replacement is an edited image, so it is **not for passports or government IDs**. The plan notes that passports, residence permits, resident registration cards, driver's licenses, and exam documents that follow passport rules do not accept edited photos, and it covers only résumé, student/employee ID, and profile photos, which have no such rule. The app shows this notice on screen and in every file it saves.

| Output | Size | Pixels |
|---|---|---|
| Résumé photo | 3×4 cm | 354×472 |
| Student/employee ID photo | 3.5×4.5 cm | 413×531 |
| Profile photo | Square | 800×800 |

All three formats are saved at 300 DPI, and the résumé (10 photos) and student/employee ID (8 photos) formats also produce a 6×4 in (1800×1200 px) print sheet.

The plan set three implementation goals: relighting that runs on every frame without any training; background separation and replacement within a single frame without a pretrained segmentation model; and a seven-rule checker that tells the user which rule failed and why. The original plan was for the only pretrained model to be the face landmark detector (MediaPipe); FBA and MODNet, which this post covers, were added later as optional and comparison paths.

The plan's evaluation criteria are targets, not results. They include 10 fps or more on a laptop CPU, a cheek brightness balance **R_LR** (the ratio of the mean brightness of the left and right cheeks) of 0.90–1.10, and a mask IoU of 0.95 or higher (with rembg as the reference), among others.

## Project and team

relight is a project four of us built in November–December 2026, and the code is in the public repository `hanbin5/relight`. It is split into the Python 3.12 package `idphoto/` (a PySide6 GUI, in Korean and English) and the experiment and evaluation scripts in `tools/`. Plan v2 divides the work into modules (A capture and relighting, B background separation and replacement, C geometry, output and GUI, D checker and evaluation) and was written so that each person owns one. The name fields in the plan are empty, so the division of roles below is based only on commit, PR, and issue records.

![Schedule chart from plan v2. Module work, team gates, and course deadlines are marked week by week from November 2 to December 10](/figures/relight-webcam-id-photo/plan-timeline.png)
*Figure 1. The schedule from plan v2 (English original). It is a planning-stage chart and not a record of actual progress. The team gates are scope decision on November 2, relighting on the 8th, 10 fps on the 15th, and freeze on the 22nd.*

| Who | What | Evidence |
|---|---|---|
| Whole team | The plan covering scope, modules A–D, the seven rules, the evaluation plan, and the schedule | `docs/id-photo-survey-plan-v2.md` |
| A teammate | crown measurement and the face crop mode, relighting improvements (removing gray blotches on both cheeks), integration of the checker and evaluation tools | PR #2, #4, #5 |
| A teammate | The November 28 FBA fix (also run at 640 px width at capture time, and skipped when there is no known background) and the branch for submission | Commits `f22e112`, `ca8ec50`, `submission` branch |
| Me | The first end-to-end prototype implementing modules A–D of plan v2 at once (NumPy only, a synthetic face renderer, evaluation and fps tools, 53 tests) | Commit `8c61a88` (11-02) |
| Me | Replaced the background separation that broke in a real room with a k-means color model and a head-and-shoulders prior, and strengthened rule 7 | Commit `50f050d` (11-02) |
| Me | Matched the target lighting to head yaw so that the relit cheeks stay even when the head turns, and calibrated the sharpness criterion per camera | Commit `9f08e4b` (11-02) |
| Me | A document that explains the background separation pipeline step by step (`module-b/matting`), an FBA head matting experiment (`module-b/person-prior`), and a clothing restoration experiment (`module-b/clothing`) | Commit messages and READMEs on the three branches (11-19–25) |
| Me | Clothing restoration, the FBA + Clothing presentation mode, asynchronous snapshots, an MPS option, and experiment reports in English and Korean | PR #3 (squash `75862ea`, 11-26) |
| Me | The MODNet comparison path, central person selection and abstain, a replay benchmark tool, a UI for choosing between the traditional and MODNet alpha, and setting FBA + Clothing as the default mode of the prepared app | Commits `811a75f`, `04b3b21`, `1c658eb`, `e0f193a` (11-27) |
| Me | Compared a teammate's crown crop branch on the same webcam photos (not a judgment of accuracy) | Commit `4184fa1`, issue #1 (11-12) |

PR #3 was merged with a squash so that the photo outputs would not remain on main, so main shows it as a single commit, and the individual commits remain on the `hanbin5-fba-clothing-comparison` branch.

## Approach

### The path of one frame

![Pipeline diagram from plan v2. A webcam frame goes through face landmarks, lighting estimation, relighting, person mask, new background, checker, auto shutter, head geometry, crop and scale, and output, in that order](/figures/relight-webcam-id-photo/pipeline-overview.png)
*Figure 2. The system pipeline in plan v2 (English original). The “10 fps or more” in the title is the plan's target speed and not a measured value. This diagram predates the FBA and MODNet paths.*

So that the relit, background-replaced frame on screen is what ends up saved as the photo, the live view runs on a frame downscaled to 640 px wide, and when the shutter is pressed the same camera frame is processed again at full resolution. Below are the stages and files as the README lists them.

| Stage | Module | Files |
|---|---|---|
| Camera, exposure and white-balance lock, sRGB→linear | A | `capture.py`, `color.py` |
| 478-point face landmarks (pretrained) | C | `landmarks.py` |
| mesh normals, 9-term spherical harmonics (SH) lighting estimation, 5-frame averaging, ratio relighting | A | `relight.py`, `mesh.py` |
| Color model, Otsu, opening/closing, guided filter, spill removal, background compositing | B | `matting.py` |
| crown and pose, crop and scale, print sheet, 300 DPI file, GUI | C | `geometry.py`, `gui.py`, `i18n.py` |
| Seven rules and coaching messages, auto shutter | D | `checker.py` |
| Wiring, settings, shutter rendering | All | `pipeline.py`, `config.py` |

The seven rules are even light (R_LR and shadow ratio), glare, sharpness (Laplacian variance), head pose, eyes open (EAR), expression (mouth opening), and a clean cutout (the proportion of uncertain alpha and the person–wall contrast); the auto shutter fires when all seven pass for five consecutive frames. The thresholds are drafts. The traditional image processing is implemented in NumPy (`npimg.py`), and OpenCV is used for the camera and file I/O. The modules pass a single `FrameContext` (`idphoto/context.py`) between them, and fields that became necessary during implementation, such as `ratio_map`, `color_gain`, and `all_person_alpha`, were added to the plan's fields.

### Traditional background separation (Module B)

The plan's approach was to estimate a single wall color from the top corners of the frame, score pixels with distance, chromaticity, and a head-and-shoulders prior, and composite with Otsu, morphology, a guided filter, and spill removal; the first prototype (`8c61a88`) followed this. But when I tested it in a real room with a clothes rack, a door, and ceiling lights, the mask came out blotchy. The samples from the top corners mixed in the window, ceiling, and door frame, so dark hair was classified as a “shadowed wall” and a ceiling light was classified as part of the head. So I changed the model in `50f050d`.

- **Color model**: The background is 8 k-means clusters of the pixels that the landmarks designate as outside the person, and the person is 5 clusters from the face, the hair below the crown, and the column region below the chin. Each pixel is compared on whether it is closer to the nearest background color (brightness from 0.5 to 1.25 times is allowed so that wall shadows stay background) or to a person color.
- **Head-and-shoulders prior**: The skull and neck are set to 0.88 and the inside of the shoulder line to 0.7, which keeps a black top in front of dark clutter. After Otsu and morphology, only the region connected to the face is kept and holes are filled.
- **Edges**: I changed the guide of the guided filter from brightness to the frame color and reduced the radius to 6 px (the plan's 15 px window spread a gray halo). Spill removal uses the mean background color around each edge pixel instead of a single wall color.
- **rule 7**: It looks at the proportion of uncertain mask pixels together with the person–wall contrast measured on both sides of the shoulder line (0.12 or more, based on the weaker side). A top that is the same color as the wall remains a hard case. If this check fails at shutter time, the saved photo keeps the original wall and the result window says so.

The `module-b/matting` branch (commit `3047eb0`, 11-19) has a step-by-step visualization of what this pipeline computes for one frame. Below is the part for my own webcam frame shot2 (in front of a bright roller blind, with a window at the lower right). The document says the figures are intermediate values obtained by running the main code step by step without changing it, and that the final alpha is pixel-for-pixel identical to the real pipeline output (maximum difference 0 for all four images).

![Four stages of my webcam frame shot2 going through background separation. Top left is the original, top right the foreground probability from color alone, bottom left the score, and bottom right the outline of the final binary mask. The mask spills toward the window at the lower right](/figures/relight-webcam-id-photo/shot2-matting-steps.webp)
*Figure 3. Background separation stages for shot2 (from the top left: the original, the foreground probability from color alone p_color, the score, and the binary mask at threshold t = 0.508). Source: `docs/module-b/matting/` on the `module-b/matting` branch. The document treats this photo as a failure case.*

The document gives two explanations. The colors of the scenery outside the window are in neither color model, so p_color is biased toward the foreground and the mask leaks into the window (the protrusion at the lower right of the figure). And the outer shoulders of the jacket (khaki) look like a darker version of a gray roller-blind cluster, so the prior of 0.7 puts the score near the threshold and the boundary turns jagged.

### Clothing restoration

The weakness I confirmed on real photos was that clothing outside the shoulders gets cut off. The existing gate excludes everything outside an assumed person shape from the person while also using those pixels as background color samples, so if the shoulders are wider than assumed, the clothing is not only cut off but its color is learned as a “background color.” The first attempt, widening the global gate, also changed the hair boundaries in shot3 and test9, so I did not use it.

The approach I chose (`06ec619`) is to keep a separate clothing-only color model. It uses 8 background clusters and 5 clothing clusters, and searches only a region that starts below the chin and whose half-width widens from 0.6 to 2.8 times the face width. Only pixels whose clothing score is higher than the original Otsu threshold and whose distance to the clothing model is less than 2.5 are added to the existing mask, and after that they go through the existing morphology, face connectivity, and guided filter unchanged. Because the design only adds supported pixels, it cannot remove background that is already in the mask. There is a separate fallback for close-ups where there are fewer than 50 chest samples and enough space below the chin; among the 12 photos, it triggered only on shot5.

### FBA + Clothing: automatic trimap

**FBA** is a pretrained matting model that takes an image and a **trimap** (definite foreground, definite background, and an unknown region) and estimates alpha. Here a person does not draw the trimap; it is created automatically from the alpha produced by the traditional pipeline above (Clothing).

```text
definite foreground: the region where the alpha > 0.5 mask is eroded by face width × 0.06, ∪ the face mask
definite background: outside the region where the same mask is dilated by face width × 0.5
                     (the body envelope below the chin is left unknown unless it is definite foreground.
                      Its half-width runs from 1× to 3.5× the face width over the eye–chin distance)
unknown:             everything else
```

The foreground color that FBA outputs is converted to linear light and then multiplied by the relighting ratio (`ratio_map`) and the color gain (`color_gain`) before compositing. This result is conditional on the Main/Clothing mask and the landmarks. Background that wrongly enters the definite foreground cannot be erased by FBA, and clothing treated as definite background cannot be brought back. In a prepared environment (Torch and verified local weights), FBA + Clothing is selected by default, and if they are missing, the app shows the reason and falls back to traditional Clothing. The code is MIT-licensed, but according to its authors' notice the public weights are **non-commercial only**, so the app does not download the weights or agree to the terms on the user's behalf; the user downloads them directly with `tools/fba_reference.py --accept-noncommercial`. It is a local mode for class presentations.

### Asynchronous snapshots

Waiting for one FBA frame would slow down the whole preview, so a job scheduler (`idphoto/fba_jobs.py`) runs FBA in a separate worker. In PR #3 it was an `FbaJobs` with a single worker, and `811a75f` generalized it into `ModelJobs`, which separates the preview and capture workers.

- The large view shows the most recently finished **FBA snapshot** along with the elapsed time of that frame, and the Clothing real-time preview is shown separately beside it. While waiting for the first snapshot, or when no face is found, the large view is also Clothing.
- The preview job has a single waiting slot, so it is always replaced by the latest frame. The capture job runs in a separate worker with the frame and settings from the moment of capture, and rejects a new request if one is already running.
- `gui.on_fba_snapshot` discards snapshots whose generation, background, or strength differ, that are older, or that were requested before a settings change, so a past alpha is not laid over new video.
- Because the checker, the auto shutter, and the capture fallback that keeps the original wall when the background check fails are based on the Clothing preview, README_kr notes that their verdicts can differ from those of the earlier check based on the FBA alpha. The final photo is a new FBA result run on the capture frame, not the saved snapshot.

After PR #3, a teammate changed capture to run FBA at 640 px width as well and to upscale only the alpha and color correction to the original size before applying them.

### MODNet comparison and central person selection

**MODNet** is a pretrained model that separates a person without a trimap. It is an opt-in comparison path that is turned on only with `--presentation-modnet` and a local ONNX model, and it is not used together with FBA. For the shutter, a separate optional path, BiRefNet (CPU only), can be used, and the preview stays MODNet.

`811a75f` introduced this path together with central person selection. Faces are gathered from the full frame and overlapping crops, duplicates are removed, and the face whose bounding-box center is closest to the screen center is chosen. The foreground component (alpha above 0.02) of the selected person is taken as that person's, and the app **abstains** if there is a shared component, if there is an unexplained component (at least max(64 px, 0.05% of the frame)), or if there are no face or background samples. When it abstains, it shows a solid-color background and blocks capture, and even the Before view does not expose the original. The selection is checked again on the capture frame, and if there are multiple faces, the “original wall” option (원문: “원래 벽”) turns into the estimated solid-color wall. The traditional mode keeps using the existing single-face detector and does not guarantee central person selection or removal of other people.

## Results

The figures are those written in the README and reports, and unless otherwise noted they were measured on an Apple M4 Pro.

### The whole app: a team-level record centered on synthetic faces

The README's “Results so far” is the team's current state, including the relighting improvements. Most of it consists of values from checking each module against synthetic faces (`idphoto/synthetic.py`) whose ground truth is known, so it is not the human-subject result that the plan required.

| Item | Result | Condition |
|---|---|---|
| relighting | A face with R_LR 0.41 from a side window goes to 0.96, and the shadow ratio goes from 15% to 0%. Even side lighting down to an R_LR of about 0.28 is corrected into 0.90–1.10 | Synthetic faces |
| relighting | R_LR 1.01–1.37 → 0.98–1.03 (11 photos), 1.93–2.64 → 1.04–1.08 (3 side-lit frames) | 11 real photos in `docs/evaluation/test` and 3 frames from screen recordings of the app (strength 0), not a human-subject evaluation |
| matting | IoU 1.000 against the ground-truth mask (4 wall and top combinations); for a top the same color as the wall it is 0.82, and rule 7 flags it | Synthetic |
| Real cluttered room | The head, face, and black top are kept and the room is replaced. The edge near the clothes rack is inaccurate, and because only 65% of the background is a single color, rule 7 asks for a solid-color wall | 6 webcam frames, qualitative assessment |
| checker | The 8 intended defects each fail on their own rule, and the normal frame passes all 7 | Staged defect frames |
| Speed | Full live pipeline 16–22 fps (45–62 ms per frame) | Including MediaPipe, 1280×720 input |
| Tests | 331 passed, 2 skipped | Latest local run |

The commit message of `9f08e4b` says that in 4 of 9 webcam frames in a ceiling-lit room R_LR fell outside 0.90–1.10, and that after the target lighting was matched to head yaw all 9 frames were 0.97–1.05, but according to the README those frames were not preserved, so they cannot be measured again.

### Input and crown crop on my own webcam photos

Among the local evaluation photos, shot2–shot5 are webcam frames (1280×720) of me taken in the same room. shot2–4 are nearly the same scene, and shot5 was taken closer to the camera.

![Four webcam frames taken in the same room. From the top left they are shot2, shot3, shot4 and shot5, and the same person sits in front of a white roller blind](/figures/relight-webcam-id-photo/webcam-frames-shot2-5.webp)
*Figure 4. The four webcam frames used for the comparison (from the top left shot2, shot3, shot4, shot5; only resized). Source: `docs/evaluation/crown-crop/originals/`.*

My commit `4184fa1` (11-12) and issue #1 compare a teammate's crown crop branch on these photos. In Figure 5, the top row is shot2 and the bottom row is shot5; in each row the left is `main` and the right is `module-c/crown-crop` in explicit face mode (the shot3 and shot4 rows work the same way and are left out). As the repository README says, the markers are estimates, not ground-truth labels, so this comparison is not evidence that accuracy improved.

![Crown crop comparison for shot2 (top) and shot5 (bottom). In each row the left is main and the right is the explicit face mode of the crown-crop branch, with dots and lines marking the top of the head and the chin](/figures/relight-webcam-id-photo/crown-crop-shot2-shot5.webp)
*Figure 5. Crown crop comparison (shot2 on top, shot5 below). Source: the first and fourth rows of `docs/evaluation/crown-crop/comparison.jpg`.*

### Running the lighting correction on my own photo

The relighting rows in the table above are the team's recorded values on synthetic faces and on the photos in `docs/evaluation/test`. While writing this post I checked out `main` (`7c55946`) again and ran the repository's `tools/process_image.py` on one of those photos, shot5. The only model I downloaded was the MediaPipe face landmark model (3.8 MB); I used no FBA or MODNet weights.

```bash
uv sync --group dev
uv run python tools/fetch_model.py
uv run python tools/process_image.py docs/evaluation/test/shot5.jpg --background wall --png
uv run python tools/process_image.py docs/evaluation/test/shot5.jpg --background white --png
```

The settings are the defaults (strength 1.0, Clothing on, FBA and MODNet off). For a still photo the tool feeds the same frame five times to fill the 5-frame lighting average. Figure 6 shows three images cut with the same crop box: the input on the left, the lighting correction in the middle (`--background wall`, original wall kept), and the default output on the right (`--background white`, lighting correction plus background replacement). Apart from the crop, the side-by-side layout and resizing, nothing is retouched.

![Three crops of my shot5 face with the same box. Left, the input, where the left cheek is darker than the right. Middle, after the lighting correction, where both sides are closer in brightness. Right, the default output with a white background, where a stair-stepped light fringe shows along the hair edge](/figures/relight-webcam-id-photo/shot5-relight-strip.webp)
*Figure 6. shot5: input, lighting correction (original wall kept), and default output (white background), from the left. The crop is the tool's own profile box; this is my local run and is not committed to the repository.*

- **Lighting.** The R_LR (left-right brightness ratio) printed by the tool went from 1.24 to 1.00, inside the 0.90–1.10 target. This is in line with the 1.01–1.37 → 0.98–1.03 range reported for the 11 photos in the table. When I split the face region of Figure 6 in half and average the sRGB red channel, the left half went from 166.5 to 174.2 and the right half from 173.6 to 173.0 (my own measurement, not a project metric).
- **Checker.** The frame is flagged as failing two of the seven rules: sharpness (108.4, ≥ 120 required) and head_pose (pitch 15.2°, allowed −5° to +12.5°). That is expected for a close-up with the head tilted down; in the app this frame would get the "the photo is blurry…" and "Face the camera straight on" coaching. The batch tool saves the files even when a rule fails.
- **Background replacement.** The right-hand output passes rule 7 (clean_cutout) at 0.010, but to the eye there is a stair-stepped light fringe along the hair edge and a white band along the edge of the right shoulder. Passing rule 7 does not mean the edge is clean.

This is a qualitative check on a single photo, not evidence of accuracy. The limit below about picking thresholds while looking at the same photos still applies.

### Clothing restoration

On a synthetic scene (320×280) with known ground truth, I compared the proportion of each designated target region with alpha above 0.5 (retention) between the old code and the improved code. Each entry is live / full grid.

| Synthetic target | Target pixels | Before | After |
|---|---|---|---|
| A khaki jacket outside a black inner top | 13,932 | 0% / 0% | 100% / 100% |
| A white sleeve where the old gate is below 0.05 | 658 | 0% / 0% | 100% / 100% |
| A dark top with dark room clutter | 26,304 | 95.38% / 95.15% | 100% / 100% |

After the improvement, the wrongly included foreground was about 0.013–0.016% of the whole image. This scene only confirms the intended regression and is not accuracy on real photos.

For real photos I compared on 12 local photos (shot2–shot5, test1–6, 8, 9), and there are no ground-truth masks. The 12 are not independent scenes, and shot2–4 are almost the same scene. In an earlier run before the close-up fallback was added (code `4276adf`), relative to Main, the number of pixels above alpha 0.5 rose by 161,275 and fell by 9, summed over the 12 live photos. In the most recent experiment, relative to the previous clothing code, only shot5 gained 31,525 pixels (live) with no removals, and the binary masks of the other 11 were identical. These pixel counts may include background, so they are neither accuracy nor the amount restored.

Adding FBA makes the jacket in shot2 more opaque, but in test6 and test9 the background becomes more prominent, so it could not be called consistently better. The clothing trimap raises the added region to definite foreground while loosening the surrounding definite background to unknown, so in the enlarged unknown region FBA can leave the wall or shadows. **Guarded FBA** keeps Main's trimap and reruns FBA after raising to definite foreground only those unknown pixels that the clothing trimap marks as definite foreground and for which the first Main-based FBA alpha exceeds 0.75. The value 0.75 was chosen after looking at these photos and has not been validated on independent photos. The leakage in test6 and test9 decreased, but it was not better on every photo, so it remained an offline experiment that did not change the app's algorithm.

The offline candidates were not put into the app either. SCHP (LIP 20-class ONNX) also cut off the clothing in test2, Sapiens 0.3B (CC BY-NC 4.0) erased most of the top in test2 and test4, and an HSV/connectivity probe was rejected because it kept only 692 of the 2,150 sleeve pixels resembling the wall in the synthetic counterexample (the current implementation keeps 2,020 in live).

### FBA speed and asynchronous snapshots

The measurement conditions are the 640×360 frame of the same shot3, cached landmarks, strength 0, and the local FBA weights (tile 768, overlap 96, Torch 4 threads); it is an offscreen measurement that excludes the camera, landmark detection, and screen rendering.

| Path | Result |
|---|---|
| Single path (before async), mean of 8 warm runs | Main 33.2 ms, Clothing 36.3 ms, FBA + Clothing 273.1 ms (3.66 fps), FBA first frame 684.5 ms |
| Async worker, input up to 30 fps, 8 s excluding the first 2 s | Main 27.0 fps, Clothing 25.75 fps; with FBA selected, Clothing 22.125 fps and FBA snapshots 4.0 fps (mean snapshot elapsed time 0.335 s) |
| CPU vs MPS (`--fba-device`), input 30 fps, 9 s excluding the first 3 s | CPU FBA 3.33 fps (mean frame elapsed time 388 ms), MPS FBA 9.00 fps (197 ms). Clothing 19.78 and 21.44 fps, respectively |

24 fps is the bar this repository uses for the replay gate and the FBA comparison (the plan's target is 10 fps), and no FBA path reached it. The asynchronous snapshot did not make FBA faster; it is a way of decoupling the slow FBA from the Clothing preview. The FBA result on the large view is a frame 0.2–0.4 s old on average, and because the separate inference shares the CPU, the preview cannot be guaranteed to be always smooth. On 12 photos at 640 px, the maximum alpha difference between CPU and MPS was 0.00002769 and one pixel overall changed its alpha 0.5 classification, but this is the difference between two implementations, not accuracy ([per-photo CSV](https://github.com/hanbin5/relight/blob/main/docs/evaluation/clothing/fba-performance/cpu-mps.csv)).

Candidates for speeding things up or covering the latency were not adopted. A 320 px input ran at about 20.7 fps, short of 24 fps, and differed a lot from the existing result (in test9, 23,804 fewer pixels above alpha 0.5). The candidate that moves the previous FBA composite with optical flow had, on 8 of the 12 brightness-raised live photos, a larger mean color difference in the boundary region than the previous snapshot, and holes were visible in the head and clothing. The candidate that composites by moving the previous alpha with brightness normalization and bidirectional flow reduced the mean absolute alpha difference from the new FBA from 0.0321 to 0.0167 under slow motion, but fast motion and compound cases were rejected by the safety condition, and even on still video the boundary RGB differed by 4.9/255 on average. This comparison is a difference from the new FBA, not an error against ground truth, and it was checked only with synthetic motion, occlusion, and brightness changes.

### MODNet and central person selection

- **Selection behavior**: On two synthetic people whose bodies are apart, the other person was erased, and on pairs that touch or overlap it abstained. On a public real photo of five NASA people, no faces were detected, so it abstained. On the 12 local single-person photos, the live alpha, rendered pixels, and checker verdicts were the same as with the earlier face path, and this is not accuracy.
- **Face detection**: On 60 frames of public video and 4 multi-person images, the median of the overall detection was 12.0 ms (full 3.68, left 0.82, right 0.84, center 3.48 ms), and the left and right crops found faces that were missed in the synthetic multi-person cases. The README notes that the center crop added no faces in this small sample but that there is no basis for omitting it, and these values cannot be summed with the replay time.
- **Implementation equivalence**: Using the installed wheel, the CPU and CoreML alphas were compared twice, on 12 photos and 3 fixed grids (ONNX Runtime 1.32.0). The maximum absolute differences were 1.76e-5 and 1.42e-5, the means were 3.45e-8 and 3.28e-8, and the minimum 0.5-mask IoU was 0.99999983 and 1.0. This is implementation equivalence, not ground-truth accuracy.
- **wall estimator**: The new implementation was applied only to the wall color estimation of the MODNet live preview (the shutter's full-resolution rendering uses the existing implementation); the median dropped from 13.87 ms to 7.53 ms (p95 18.22 → 12.40 ms), and the output was bit-for-bit identical on 20 pairs of 640×360 synthetic inputs and on the 12-photo cache. This verifies implementation equivalence and runtime, not mask accuracy.

I measured the MODNet preview and the BiRefNet capture for 80 seconds with `tools/bench_modnet_live.py`, which replays public video. To pass, the paint rate that has completed through the 7-rule check must be at least 24 per second both on the overall average and in every 10-second window, and the source-read→paint p95 must be at most 100 ms; a run in which the shutter was pressed must satisfy the same two conditions for the button→result-window interval as well. It is not a real camera test.

| Run | Result | Verdict |
|---|---|---|
| Before capture instrumentation | Preview 28.56/s (pass), the 9.519 s capture interval at 23.53/s, longest paint gap 407.39 ms | Reclassified as a capture gate failure |
| No shutter | 25.29/s, p95 77.10 ms, one interval at 23.9/s | Fail |
| One shutter | 24.26/s, lowest interval 20.9/s, capture interval 19.80/s | Fail |
| Strict run (5 clips, 30 Hz, shutter at +13 s) | 23.81/s, p95 105.35 ms, last four intervals 17.7, 16.3, 20.9, 19.5/s (first four intervals 27.6–29.6/s) | Fail |
| No shutter after applying the wall estimator | 26.94/s, the 40–50 s and 50–60 s intervals at 21.3 and 22.5/s | Fail |
| Same code, one shutter at +13 s | 29.44/s, every interval at 24/s or more, p95 71.99 ms, button→result 9.030 s | Pass |
| Window-exposure-checked, no shutter, 3 runs | 29.83, 29.81, 29.81/s, p95 57.76, 54.15, 51.91 ms | All 3 pass |

Some runs passed, but that does not erase the earlier failures, and the cause has not been established. According to the README, the series that passed kept the window always on top, used `caffeinate -d -i`, and recorded the window exposure state, while the earlier failed runs did not record exposure, so the two cannot be compared directly. One public 4K video (`0002`) uses about 2.8 s of CPU per second just to decode and downscale at 30 Hz without the app (about 1 s for the other videos) and can add contention to the replay, but the no-shutter run was slow on `0001` as well, so this is not the whole explanation.

## Limits and remaining work

- **Accuracy was not measured.** The 12 photos have no ground-truth masks, shot2–4 are almost the same scene, and values such as the thresholds, gamma, and 0.75 were chosen while looking at the same photos. The comparison images and test9 are not in the repository. Talking about accuracy would require hand-drawn masks and a temporal evaluation.
- **Clothing restoration is a limited improvement.** Objects or walls of a color similar to clothing (test1, 2, 9 and test6) can remain, close-up samples can confuse a similarly colored wall and clothing, and crossed arms or an occluded chest can break the assumptions about samples and shoulder position. Saving at the original resolution, warm start on real consecutive frames, landmark jitter, and sustained performance on a webcam were not evaluated.
- **FBA is not real-time.** The snapshot is a past frame, the weights are non-commercial only, and the result is conditional on the trimap. Behavior on a real camera and in a native window has not been verified.
- **MODNet selection is a conservative heuristic.** It does not distinguish person instances, so it can miss small or turned-away faces, and an undetected person attached to the selected foreground can remain. The replay used public video, and the cause of the failures above has not been resolved.
- **The same photo can come out differently depending on processing order.** The app's landmark detector defaults to VIDEO (tracking) mode, so the state from the previous photo affects the next one. In the README of the background separation branch, test5 failed rule 7 when processed alone (contrast 0.005) and passed after test4 (0.305). The report notes that the clothing restoration experiment caches landmarks detected in image mode, so the values can change when they are detected again in a new environment.
- **Unfinished items for the whole team.** The README's unfinished list still includes testing on the team's webcams and rooms; the thresholds are drafts (EAR 0.23 may need per-user values); the C.1 comparison studies, such as the rembg and ArcFace baselines, a blind evaluation, and usability testing, are not in this repository; and the extension goals have not been started.
- **main and the submission branch differ.** The `submission` branch of November 28 makes FBA mandatory and removes the Clothing, FBA, MODNet, and BiRefNet options and the experiment flags, and it also leaves out the documents and tests. The MODNet path and selection UI in this post exist only on `main`.

## References

- Repository: [hanbin5/relight](https://github.com/hanbin5/relight)
- [README (English)](https://github.com/hanbin5/relight/blob/main/README.md) and [README_kr (FBA asynchronous snapshot and MODNet report)](https://github.com/hanbin5/relight/blob/main/README_kr.md)
- [CLOTHING_EXPERIMENTS.md (clothing restoration experiment report)](https://github.com/hanbin5/relight/blob/main/CLOTHING_EXPERIMENTS.md)
- [Plan v2](https://github.com/hanbin5/relight/blob/main/docs/id-photo-survey-plan-v2.md) and [Module B background separation overview](https://github.com/hanbin5/relight/blob/module-b/matting/README.md)
- [PR #3 — Add opt-in FBA and clothing presentation mode](https://github.com/hanbin5/relight/pull/3) and [Issue #1 — crown crop comparison](https://github.com/hanbin5/relight/issues/1)
- Commits: [`8c61a88` (first prototype)](https://github.com/hanbin5/relight/commit/8c61a88f9ab0b0c40091c3f642d6e8b4dbd21d15), [`50f050d` (background separation in a cluttered room)](https://github.com/hanbin5/relight/commit/50f050d16265ae466fd9dabf271d70da88fdb808), [`75862ea` (PR #3 squash)](https://github.com/hanbin5/relight/commit/75862eabead0669a0af733e4d1456536fb412925), [`811a75f` (MODNet and central person selection)](https://github.com/hanbin5/relight/commit/811a75fd2d2a451f8113d9957df6abaf27b1e72b)
- [`submission` branch](https://github.com/hanbin5/relight/tree/submission)
- External code: [FBA Matting authors' repository (including the weight terms)](https://github.com/MarcoForte/FBA_Matting), [MODNet](https://github.com/ZHKKKe/MODNet), [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker), [SCHP](https://github.com/GoGoDuck912/Self-Correction-Human-Parsing), [Sapiens](https://github.com/facebookresearch/sapiens)
