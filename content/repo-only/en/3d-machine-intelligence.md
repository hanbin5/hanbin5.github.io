---
title: "3D Machine Intelligence: An Experiment Log from DINO-WM Reproduction to PhD-WM"
dek: "Over one semester I reproduced DINO-WM and then probed where a world model breaks when the camera, cloth size, and physical quantities change. This post organizes the experiments in the thread0 repository as question, setup, result, and interpretation."
date: 2026-12-12T09:08:00+09:00
category: "Log"
readtime: "25 min read"
tags:
  - 3d-machine-intelligence
  - world-model
  - dino-wm
  - experiment-log
publish: true
---

> [!tldr] At a glance
> In Team 06's project for the Fall 2026 3D Machine Intelligence course (Task T12, Latent World Model), I reproduced the baseline DINO-WM and then tested where it breaks outside its training distribution: camera, cloth size, water, sand, and speed.
> The experiments are recorded on eight of my branches in the `thread0` repository. This post turns that record into a dated timeline and per-experiment question, setup, result, and interpretation. The numbers follow the results I recorded in the READMEs and issues at the time of the experiments.
> The hypotheses from this work led to [PhD-WM](/en/posts/phd-wm/). Its results and limits are in that post; this one covers the path to it. Most experiments are simulations with one to three seeds, and I wrote down the failures and undecided verdicts as well.

## Background and goal

The course project's question can be summed up in one sentence from the proposal (October 15): does a world model that predicts the future in latent space learn physical laws, or only the statistics of its training distribution? The starting point was that if a model trained only on small cloth fails to predict a larger cloth that obeys the same laws, and reverts to the size it saw in training, it is hard to say it understands the physics. The baseline was DINO-WM, which predicts the next feature on top of frozen DINOv2 features, and in the course I gave a talk introducing the DINO-WM paper. My October 22 midterm talk (13 slides) covered a DINO-WM recap and the research question. Its table of contents also listed candidate encoders (LeWorldModel, Semigroup-JEPA), candidate predictors (Neural Operator, pixel world models with physics, NeuIDO, neural conservation laws), and an analysis of DINOv3, but there are no slides on those candidates. How the problem narrowed down to the predictor is written up in the [midterm section](#midterm-presentation-defining-the-predictor-problem).

So the experiments went through three stages.

1. Check that the baseline can be trusted. Reproduce DINO-WM's results with the released checkpoints and with models I trained.
2. Find where it breaks. Move the camera, the amount of material, the cloth size, and the speed outside the training range.
3. Narrow down the cause and change the structure. Rule out the encoder, the decoder, and training length one at a time, then try a Hamiltonian-structured predictor (LeHami) and PT-C, which gives every patch a momentum.

PT-C in the last stage is the model of [PhD-WM](/en/posts/phd-wm/) (Preprint, 2026). The PT-C code was developed on the [`hanbin5/ptc-cloth`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/ptc-cloth) branch of `thread0` (commit [`56a682b`](https://github.com/jongmin-s-multicore/thread0/commit/56a682b)) and moved to the public repository [`PhD-WM`](https://github.com/jongmin-s-multicore/PhD-WM), whose README calls the model PT-C in the code and result documents. So the work went from the DINO-WM reproduction and the search for its limits in `thread0`, to the PT-C experiments, and then to PhD-WM.

## Team and my role

`thread0` is the team repository, a fork of the public DINO-WM code. In this post I credit as my own work only what is recorded on branches and commits under my name.

| Area | Contents |
|---|---|
| My branches | `hanbin5/local` (reproduction setup), `hanbin5/pusht-long-horizon`, `hanbin5/occlusion` (camera), `hanbin5/acwm-phys`, `hanbin5/acwm-baseline`, `hanbin5/ood-pull` (cloth size), `hanbin5/lehami-phyworld`, `hanbin5/ptc-cloth` (PT-C) |
| Teammates' work | The Reacher experiment with background distractors, the FNO vs ViT predictor comparison (issue #10), a longer-training DINO-WM baseline branch, and the implementation of C4 (a PT-C variant with a geometric structure) with issue #14 |
| External help | Runs of PT-C on an outside GPU: I requested and coordinated them in issues #12 and #13, and an outside collaborator ran them |
| Shared | The proposal and final presentations and the PhD-WM report. My part of the report is summarized in the [PhD-WM post](/en/posts/phd-wm/) |

The C4 experiment is a teammate's, so I do not present its results as mine; the 6th stage lists only the run-helper code I wrote.

## Timeline

| Date (2026) | What happened |
|---|---|
| Oct 1 | DINO-WM reproduction setup and run records, settings for 24 GB cards. Results recorded in issues #1 (PointMaze, PushT, Wall) and #2 (Rope, Granular) |
| Oct 8–9 | ACWM-Phys Pour Water loader and experiment |
| Oct 13 | Moving-camera Rope and Granular data and evaluation. ACWM-Phys Cloth Move, Push Sand, Stack Cube. PushT long-goal tooling |
| Oct 14 | Comparison with ACWM-DiT-S (issue #7), issues #4–#6. Proposal presentation (Oct 15) |
| Oct 16 | Wall retraining result and a resume-training bug fix |
| Oct 22–23 | cloth-sim reimplementation with nine sizes, issue #9. Talk (Oct 22) |
| Nov 24 | Size-mixing and size-conservation experiments written up, issue #11 |
| Nov 28–Dec 8 | LeHami on PhyWorld (K0, K2, K5, K6, projector) |
| Dec 7–11 | PT-C experiments: separating form from training recipe, mechanism checks, other physics scenes, negative results |
| Dec 9 | Final presentation and the PhD-WM report and repository |

## Midterm presentation: defining the predictor problem

How this project moved from "we reproduced DINO-WM" to "what should we ask" is recorded in the course presentation decks. Below is only what the proposal (October 15, 57 slides) and the midterm (October 22, 13 slides) show, in date order, with the deck and slide number as the source. I gave the midterm talk. This section describes the interpretation the team held at the time, so the later experimental results are connected only in the last subsection.

### A failure that reproduction alone did not explain (proposal slides 3–6)

The proposal starts from the baseline reproduction. Slide 3 lists the baseline's traits (a public pretrained encoder, DINOv2; independence from the dataset and the task) together with the fact that it failed on several tasks, and the metric table on slide 5 shows the reproduced numbers for the released checkpoints and for Rope and Granular, which we trained ourselves ([E1–E4](#1-reproducing-dino-wm-early-october)). Slide 6 then summarizes the failure on the ACWM-Phys dataset:

- It does well in distribution (InD) and fails out of distribution (OoD).
- Trained on scenes with fewer particles, it makes particles vanish in scenes with more particles.
- Adding data with more particles fixes it, so the model does not generalize on its own.
- The predictor regresses to the physics of the familiar training environment.
- Case 1: the sand flow is omitted and the sand partly vanishes. Case 2: the wrinkles are omitted and a large cloth in the real frame becomes a smaller cloth in the model.

[E6](#3-acwm-phys-physical-quantities-outside-the-training-range-october) restates these observations with numbers.

### Narrowing the cause one step at a time (proposal appendix, slides 20–29)

The proposal's appendix checks one candidate cause at a time.

| Check (slides) | What was done | What was seen | Interpretation at the time |
|---|---|---|---|
| Encoder and decoder (20–21) | The decoder might fail to draw physical changes, so OoD frames were fed to the encoder and decoded directly | The reconstruction was accurate | The encoder and decoder are not the cause |
| Model capacity (22–27) | To tell capacity from generalization, the model was also trained with OoD data (Stack Cube, Push Sand, Cloth Move, Pour Water) | Training on mixed data fixed the failure | Capacity is enough |
| Training time (28) | Generalization might emerge late, so the model was trained longer on InD only | The same failure appeared | Longer training does not make generalization appear |
| Summary (29) | The three checks above were summarized | A model trained on InD drifts back to the physical quantities seen in training | The predictor learns its training distribution, not the underlying physical laws |

This was the team's working interpretation, not a proof that it holds equally in every environment. The same checks written up with numbers in E6–E8 differ by environment. For cloth the decoder could draw the large size, but the sand decoder restored only 83% of the real amount ([E6](#3-acwm-phys-physical-quantities-outside-the-training-range-october)); training 2–8× longer left the last frame of the large cloth at 1,822–2,017 pixels instead of 4,475 (E7); and the model trained on mixed OoD data followed the mixed range, but Pour Water got worse even in InD (E8).

### From a question to a criterion (proposal slide 7, midterm slides 3–13)

Proposal slide 7 states the problem like this: the predictor learns data-specific dynamics, not data-invariant physics. The hypothesis is that, given an input, the predictor reverts to familiar training dynamics, which means the physical dynamics are not learned. So improving OoD generalization requires learning physics, not merely exposing the model to a wider range of environments, and the research question is whether a latent world model can learn physical dynamics or only the statistics of its training distribution.

The midterm first revisits how DINO-WM is built. Slides 3–5 separate the encoder, the predictor, and the decoder (the decoder is for visualizing predicted latents to debug the model), and slide 10 says to freeze DINOv2 and train the predictor to match the next latent (MSE). In this setup the part that is trained is the predictor. Then slide 11 turns the question into a criterion that can be tested. This is the criterion the talk proposed, not an established definition or a proof:

> A model understands physics if it predicts the dynamics of unseen worlds with the same laws but different physical quantities. (slide 11)

Slides 12–13 state the problem in one sentence, "the model reverts to its training distribution instead of learning physical laws", and slide 12 sets side by side the outputs for the same oversized-cloth input from a model trained with OoD data (w/ OoD) and one trained without it (w/o OoD). In the w/ OoD case the large cloth is in the training data, so it is not an "unseen world" and its output cannot be read as evidence that the criterion is met. The case the criterion asks about is w/o OoD, where the OoD input is used only at inference, and slide 12 marks that one as missing the oversized cloth.

![A rearrangement of midterm slides 11–12 in two panels. Panel 1, the test proposed on slide 11: a world model trained only on small cloth is given an unseen oversized cloth and asked whether it still predicts that cloth's dynamics. Panel 2, the observation on slide 12: for the same oversized-cloth input, the model trained with OoD data captures the oversized cloth and the model trained without OoD data misses it](/figures/3d-machine-intelligence/midterm-criterion.webp)
*Figure 1. A reconstruction of midterm slides 11–12 (October 22) using the deck's own frames. Panel 1 is the test proposed on slide 11 (does a model trained only on small cloth predict the dynamics of an unseen large cloth?), and its outcome is left as an open question. Panel 2 is the observation on slide 12: for the same oversized-cloth input, the model trained with OoD data (w/ OoD) captures the large cloth and the one trained without it (w/o OoD) misses it. Because the large cloth is in the w/ OoD training data, that case is not evidence that the criterion in panel 1 is met. Slide 11 drew the outcome slots of panel 1 with the same two frames; here they appear only under the training condition shown on slide 12. The frames are ACWM-Phys cloth scenes used in the deck, and the English labels follow the wording on the slides.*

So the proposal's question ("physics or statistics?") became a checkable form: does the prediction hold up for the same laws with different physical quantities? The later experiments that move the cloth size, the amount of matter, and the speed outside the training range follow this form.

### Candidate directions and the proposal's control plan

The midterm's table of contents (slide 2) lists, for encoders, LeWorldModel and Semigroup-JEPA, and for predictors, Neural Operator, a pixel world model with physics, NeuIDO, and Neural Conservation Laws, along with an analysis of DINOv3 and future work. But the saved 13 slides end with the DINO-WM recap (slides 3–10) and the research question (11–13), and no slide covers these candidates. So this deck is no evidence that I surveyed or compared them, and I describe them only as directions the table of contents listed for investigation.

The concrete plan is on proposal slides 8–9. Only one thing changes: the ViT predictor is replaced by an interaction-based predictor, and everything else is fixed. The fixed conditions are a frozen DINOv2 encoder and (initially) the same decoder, the same InD training data (scenes with few particles) and 100 epochs, a parameter count within ±5%, the same history and frameskip, the same MPC-CEM settings, and 50 episodes and 10 instances with 3 seeds. The ablations are oracle versus predicted latent (where does the OoD error come from?), a parameter-matched larger ViT (structure or capacity?), a neighbor radius up to global attention (does the gain need locality?), and the baseline plus more physical data. The schedule runs from setup in week 8 to the write-up in week 15.

This is a plan. In this post's record there is no evidence that the whole plan was carried out as written, and the branches I cover do not show the oracle-versus-predicted-latent check or a parameter-matched ViT comparison exactly as proposed. The FNO-versus-ViT comparison of predictors and C4 are teammates' work, and I do not present them as my results.

### How later experiments continued this frame

What follows was not known on October 22; these are the experiments that tested the question afterward. Some parts continued in a different way from the proposal's structure swap, so I connect them only as far as this post's record goes.

| Midterm question | Later experiment | Result written in this post |
|---|---|---|
| Does an unseen size revert to a trained size? | The nine-size cloth experiments with the size controlled ([E10–E13](#4-controlling-the-cloth-size-oct-22nov-24)) | The model trained on InD only drew 0.26× as 1.60–1.94× of the real one and 2.48× as 0.56–0.57×, so it was pulled toward the trained sizes, and the bias remained with longer training. Whether it learned a law about size could not be decided |
| Is another physical quantity (speed) also kept under the same laws? | The LeHami predictor on PhyWorld ([E14–E15](#5-lehami-a-hamiltonian-structured-predictor-nov-28dec-8)) | Out-of-range speed was kept on top of the LeWM encoder but only partly on top of DINOv2, from one dataset and 2 seeds |
| Does the predictor's structure change the pull? | PT-C form, training recipe, and mechanism checks ([E16–E19](#6-pt-c-the-experiments-that-led-to-phd-wm-dec-711)) | Only the free-form PT-C passed the one-step gate (0.672–0.770), the gain came from the form at 4.2× and from the training recipe at 2.00×, and there were negative results too. The main result is in the [PhD-WM post](/en/posts/phd-wm/) |

## Experiment log

Each experiment is written as question, setup, result, interpretation, and the interpretation follows the conclusion the repository itself states.

### 1. Reproducing DINO-WM (early October)

**E1. Reproduce planning success with the released checkpoints**

- **Question.** Do the released checkpoints reproduce the success rates of the paper's Table 1 on our hardware?
- **Setup.** Released checkpoints, MPC-CEM (300 samples, top-k 30), planning seed 99, 50 episodes, RTX 3090 Ti and 3090 (24 GB). I also ran open-loop CEM and GD.
- **Result.**

| Environment | Planner | Reproduced | Paper |
|---|---|---:|---:|
| PointMaze | MPC-CEM | 1.00 | 0.98 |
| PointMaze | open-loop CEM (30 steps) | 0.90 | 0.80 |
| PointMaze | GD | 0.20 | 0.22 |
| PushT | MPC-CEM | 0.92 | 0.90 |
| PushT | GD | 0.56 | 0.28 |
| Wall | MPC-CEM | 0.94 | 0.96 |
| Wall | open-loop CEM (30 steps) | 0.28 | 0.74 |
| Wall | GD | 0.04 | not reported |

- **Interpretation.** The MPC differences in the three environments are all 0.02, within the binomial standard error of 50 episodes (0.02–0.04). Wall's open-loop CEM and PushT's GD differed a lot from the paper, and I did not find why PushT GD is twice the paper's value.

**E2. Why is Wall CEM low?**

- **Question.** Is the low open-loop CEM success on Wall, compared with the paper, caused by the checkpoint?
- **Setup.** I varied the number of CEM optimization steps and retrained Wall for 65 epochs with the same settings (Colab RTX PRO 6000, single seed).
- **Result.** Success by optimization step was 0.00 at 1 step, 0.46 at 5, 0.58 at 9 (the peak), 0.54 at 10, and 0.28 at 30, so it fell as the steps got longer. PointMaze rose to 0.90. The retrained model scored 0.88 for MPC-CEM, 0.50 for CEM-30, and 0.10 for GD.
- **Interpretation.** The README links the decline to a growing latent divergence, but that is a hypothesis, and the CEM objective values were not logged, so I could not check it. The retrained model's weakness may come from a bug where the action and proprio encoders were reinitialized when training was resumed (unconfirmed), so I fixed it; the fixed code produced losses bit-identical to a single run over 462 iterations.

**E3. Training Rope and Granular directly, where no checkpoint exists**

- **Question.** Can the deformable-object results be reproduced by training directly when no checkpoint is released?
- **Setup.** 100 epochs, batch 32, seed 0. Rope took 10 h 37 min (3090 Ti) and Granular 10 h 28 min (3090). The metric is Chamfer distance (lower is better).
- **Result.** Granular reached 0.216 (paper 0.26) and was reproduced; Rope's 0.933 (paper 0.41) was not. Retraining the predictor at the paper's learning rate of 5e-5 still gave 1.157 (two runs of the original 5e-4 model gave 0.933 and 1.045), so the learning rate was not the cause. The decoded-image quality (LPIPS) was worse than the paper's: 0.043 for Rope and 0.102 for Granular, against 0.009 and 0.035.
- **Interpretation.** Most of the gap in predicted-image quality comes from the decoder (reconstruction LPIPS is also 0.039 for Rope and 0.098 for Granular). I did not find the cause of the Rope planning gap, and an issue in the upstream repository also reports failing to reproduce Rope. I did not check why Granular's validation LPIPS jumped from 0.075 to 0.703 at epoch 13 and recovered from epoch 41.

**E4. Getting the same results on a 24 GB card**

- **Question.** Can memory and time be reduced without changing the results?
- **Setup.** SDPA attention, chunked rollouts, decoding only the rollouts that get plotted, skipping CEM that has already converged, and pinning the DINOv2 hub code to commit `85a2460`.
- **Result.** Peak GPU memory fell from 19.3 to 4.3 GiB for PointMaze MPC and from 19.2 to 4.8 GiB for PushT MPC. Compared with PointMaze run on the original code path, the success rates were identical at every CEM optimization step and the other metrics were within a relative error of 3e-4. GD is chaotic and split into 0.20 and 0.14.
- **Interpretation.** The speed and memory patches do not seem to change the results. They are what let me run every later experiment on a 24 GB card.

I also built the tooling and protocol for PushT long goals (whole demos, and goal distances of 25, 50, 75, and 100 steps), but no result numbers are published on the public branches or in the issues, so I make no claim about results here.

### 2. When the camera moves (Oct 13–14)

**E5. Prediction error when the camera pose changes within an episode**

- **Question.** How does DINO-WM's next-frame latent prediction error change when the camera pose changes within an episode? This started from the Visual Shift question in the proposal appendix.
- **Setup.** I re-rendered 1,000 episodes each of Rope and Granular (20 frames, 224×224) in PyFleX from the stored particle positions (the simulation was not re-run). The cameras were fixed, randomly fixed per episode, moving at constant speed (2–8° per step), and a fast movement used only for evaluation (10–15°). The models were one trained on the fixed camera, one on random fixed cameras, ones trained on the moving camera without camera information (1 or 2 context frames), and one given the camera change appended to the action as 7 dimensions. I measured the 5-step open-loop latent MSE on 100 validation episodes.
- **Result.** 5-step latent MSE (Rope / Granular):

| Train → eval | Rope | Granular |
|---|---:|---:|
| fixed → fixed camera | 0.197 | 0.251 |
| fixed → moving camera | 3.785 | 3.393 |
| moving, camera info → fixed camera | 0.758 | 0.729 |
| moving, camera info → moving camera | 0.969 | 0.904 |

- **Interpretation.** A model trained only on the fixed camera was worse than just copying the last frame after the camera moved by only 5° (in a preliminary measurement, Rope one-step 0.939 against copy 0.387, 40 episodes). Giving the camera motion as input cut the moving-camera 5-step error by about 4× but did not reach the fixed-camera level (0.197, 0.251), and the three models trained on the moving camera were worse than copying on the fixed camera (0.433–0.501 against 0.274–0.393). The repository lists four candidate causes and says none of them has been verified.

![A 4-by-7 grid of Rope and Granular rendered with the dataset camera and with a moving camera. The same episode from step 0 to 18 shows the same scene from different viewpoints](/figures/3d-machine-intelligence/camera-moving-grid.webp)
*Figure 2. Rope and Granular rendered with the dataset camera (rows 1 and 3) and the moving camera (rows 2 and 4), steps 0–18. These are simulation renders, from `assets/occlusion_moving_camera.png` on `hanbin5/occlusion`.*

### 3. ACWM-Phys: physical quantities outside the training range (October)

The ACWM-Phys benchmark puts material in amounts that were not in training into the evaluation. Here I trained DINO-WM on four environments, Stack Cube, Push Sand, Cloth Move, and Pour Water (frozen DINOv2 ViT-S/14, ViT predictor, VQ-VAE decoder, 224 px, seed 0, one run per environment, 6.8–7.4 hours per environment on one RTX 3090-class GPU), and evaluated rollout prediction without planning.

**E6. Predictions inside and outside the training distribution**

- **Question.** Does a DINO-WM trained only on in-distribution (InD) physics get the amount of material right out of distribution (OoD)? If not, is the encoder, the decoder, or the training length responsible?
- **Result.** The pixel error was higher OoD than InD by 3.50× for Push Sand, 3.65× for Cloth Move, 1.43× for Pour Water, and 1.17× for Stack Cube. The physical quantities in the last frame (pixel counts of cloth and sand) are below. Enc→Dec is the value from passing real frames through only the encoder and decoder, so it shows whether the encoder and decoder can draw that size without the predictor.

| Quantity (last frame) | Real | Model rollout | Enc→Dec |
|---|---:|---:|---:|
| Cloth, InD | 1,819 | 1,888 | 1,790 |
| Cloth, OoD smaller | 404 | 1,129 | 388 |
| Cloth, OoD larger | 4,475 | 1,836 | 4,352 |
| Push Sand, InD | 1,792 | 1,665 | 1,729 |
| Push Sand, OoD (about 2× particles) | 3,886 | 1,843 | 3,215 |

- **Interpretation.** The large cloth should be 4,475 pixels but the rollout reverted to the size seen in training (1,836), while the encoder and decoder could draw it (4,352). The sand decoder reconstructs only 83% of the real amount (3,215), so part of that gap is the decoder's. The repository's conclusion is that the predictor learned the training distribution, not the physical law.

**E7. Does training longer help?**

- **Setup.** I trained the predictor for 2×, 4×, and 8× more steps on InD data only (on cached DINOv2 features).
- **Result.** The last-frame pixel count of the large cloth was 1,836 at 1×, 1,822 at 2×, 2,017 at 4×, and 1,923 at 8×, never approaching the real 4,475. The Cloth Move validation loss went from 0.166 to 0.150, and overfitting began at 8× (train 0.100, validation 0.150).
- **Interpretation.** Training longer leaves the same failure. The symptom did not go away with training length.

![Bar charts comparing the last-frame quantities of four environments with the real values when training steps are increased to 1×, 2×, 4×, and 8×. The amounts of large cloth and sand do not approach the real values](/figures/3d-machine-intelligence/acwm-more-training.webp)
*Figure 3. Last-frame amount of material by training length. From `assets/acwm_more_training.png` on `hanbin5/acwm-phys`.*

**E8. Mixing in a few OoD episodes**

- **Setup.** Training from scratch with OoD episodes making up about 3% of the training data (about 10% for Stack Cube), evaluated on held-out OoD episodes. I also report run-to-run variation: a second run of the same InD-only setting differed by +12% on InD, −17% on smaller cloth, and +5% on larger cloth.
- **Result.** The last frame of the large cloth (25 episodes) grew from 1,645 to 3,524 (real 4,723), the rollout MSE fell by 49%, and all 25 episodes improved. Sand (OoD 2×) improved by 49% and smaller cloth by 39%. On the other hand, Pour Water got 85% worse even on InD, and Cloth InD got 25% worse.
- **Interpretation.** The model partly follows the range that was mixed in, but the directions that were not mixed in and InD performance are not guaranteed. The Pour Water change cannot be separated from run-to-run variation. When only smaller cloth was mixed in (issue #9), the retention r(5) for large cloth was 0.40, almost the same as InD-only's 0.37, while the model with large cloth mixed in reached 0.89. For smaller cloth, the model with smaller cloth mixed in kept it at 0.98 (InD-only 0.54).

![Three line charts of how much of the OoD amount difference is kept as the rollout steps go on, for large cloth, small cloth, and sand. They compare an InD-only model, a second InD-only run, and a model with InD and OoD mixed against the real values](/figures/3d-machine-intelligence/acwm-oodmix-retention.webp)
*Figure 4. Retention by rollout step (1 keeps the same amount as real, 0 is the same as InD). From `assets/acwm_oodmix_retention.png` on `hanbin5/acwm-phys`.*

**E9. DINO-WM vs ACWM-DiT-S (issue #7)**

- **Question.** On the same test windows and frames, how does the ACWM-Phys paper's baseline (ACWM-DiT-S, about 219M parameters) differ from DINO-WM?
- **Setup.** I used the released checkpoints and the official code without changes. First, I confirmed that the comparison was possible by reproducing the paper's Table 1 within 2% on the first 50 episodes.
- **Result.** MSE (×10⁻³, InD / OoD):

| Environment | DINO-WM | ACWM-DiT-S |
|---|---|---|
| Stack Cube | 9.449 / 11.099 | 8.267 / 9.730 |
| Push Sand | 1.148 / 4.022 | 0.551 / 1.590 |
| Cloth Move | 2.983 / 10.902 | 13.664 / 16.507 |
| Pour Water | 3.062 / 4.380 | 3.165 / 4.073 |

- **Interpretation.** ACWM-DiT-S is better on Push Sand and on Stack Cube episodes that end in success, and DINO-WM is better on Cloth Move. ACWM's Cloth Move checkpoint was trained for only 11k steps, though. Pour Water is a statistical tie. ACWM-DiT-S does not fully track OoD amounts either (sand: real 3,888, ACWM 2,735, DINO-WM 1,843). I also found that `--max_trajs 50` in the official code picks the first 50 entries of the metadata. Stack Cube then contains only successful episodes and Cloth OoD only smaller cloth, so on all episodes the Stack Cube MSE is 43% higher InD and 32% higher OoD, and Cloth OoD is 2.2×. A DINO-WM with the same training budget (933k steps) was stopped after about 1.9 hours on Colab, and no comparison result is on record. The DINO-WM in the table above is the 62–65k-step model.

### 4. Controlling the cloth size (Oct 22–Nov 24)

The ACWM-Phys simulator is not public, so I rebuilt Cloth Move in PyFleX from the released videos. That lets me change only the size of the cloth and leave everything else (camera, sphere, gripper, motion) as is.

![A 3-by-3 grid of the same scene in which the cloth area varies in nine sizes from 0.26× to 2.48× the base. The orange cloth gets larger and larger](/figures/3d-machine-intelligence/cloth-sizes.webp)
*Figure 5. The nine cloth sizes in cloth-sim (0.26, 0.40, 0.60, 0.80, 1.00, 1.25, 1.60, 2.00, and 2.48× the base area). These are renders from my simulation.*

**E10. Nine sizes and mixing**

- **Question.** When only the size changes, which sizes does the predictor keep? Does it change if I train with both end sizes or middle sizes mixed in?
- **Setup.** 2,000 training and 100 test episodes per size (512×512, 16 fps, 65 frames). I froze the encoder and decoder on InD, stored the DINOv2 tokens, and trained only the predictor for 15 epochs (batch 24, lr 5e-5). The models were InD only, plus 0.26×, plus 2.48×, and plus both.
- **Result.** The number of cloth pixels drawn by the rollout divided by the real number (1 means the same as real; `*` marks a trained size):

| Size | 0.26 | 0.60 | 1.00 | 1.60 | 2.48 |
|---|---:|---:|---:|---:|---:|
| Enc→Dec | 1.01 | 1.01 | 1.00 | 0.98 | 0.97 |
| InD only (3 seeds) | 1.60–1.94 | 1.27–1.42 | 0.96–1.01* | 0.72–0.74 | 0.56–0.57 |
| InD + 0.26× | 0.98* | 1.02 | 1.02* | 0.76 | 0.61 |
| InD + 2.48× | 1.59 | 1.23 | 0.95* | 0.89 | 0.91* |
| InD + 0.26× + 2.48× | 0.93* | 1.12 | 0.97* | 0.88 | 0.88* |

- **Interpretation.** A size that was not trained gets pulled to between the real size and the trained size, and never farther from the trained size. When a new size is trained, its neighbors move along (2.00× went from 0.64 to 0.98 after 2.48× was mixed in). The repository summarizes this as "the predictor keeps only the trained sizes and their neighbors."

![A five-panel figure for the nine cloth sizes showing the rollout pixel ratio, one-step ratio, retention, M-MSE, and one-step MSE. Trained sizes are filled dots](/figures/3d-machine-intelligence/cloth-sim-sizes-chart.webp)
*Figure 6. Prediction results by cloth size (filled dots are trained sizes). From `assets/ood_c1_cloth_sim_sizes.png` on `hanbin5/ood-pull`.*

**E11. Training only on the four middle sizes**

- **Question.** Does a model trained on 0.60, 0.80, 1.25, and 1.60× (mid4) keep the unseen 2.48×?
- **Setup.** 4 seeds, 100 test episodes. I measured how far the cloth was pulled from the real size toward the end of the training range with u_law (0 keeps the real size, 1 is the pull of a model trained only on InD).
- **Result.** In seeds 0 and 3, 2.48× was mostly kept in a one-step prediction (u_law 0.190–0.324) but was pulled halfway in the rollout (0.431–0.525). The rollout in seeds 1 and 2 was scattered between 0.201 and 0.622. I could not decide 0.26× because the results wobbled from checkpoint to checkpoint.
- **Interpretation.** Even when trained only on middle sizes, the model mostly keeps a larger size for one step but not over a rollout. The verdict rules were set before seeing the results; I changed the rules once on November 18, and the first verdict is kept in the result document.

**E12. Training longer or lowering the learning rate**

- **Setup.** 4 mid4 seeds, 30 epochs, bootstrap 95% confidence intervals. I measured the bias D (rollout size error on the four trained sizes) and the wobble F between epochs.
- **Result.** Doubling the epochs did not reduce D (×0.938), and lowering the learning rate to 0.1× reduced F to ×0.474 but left the bias (D 0.0368, Enc→Dec 0.0124). A model trained on all nine sizes wobbled too (F 0.084 to 0.058).
- **Interpretation.** Neither more training nor a lower learning rate removed the size bias and the wobble.

![Two rows of line charts for four mid4 seeds from epoch 10 to 30, showing the rollout pixel ratio of the trained sizes and u_law at 2.48×. The values swing a lot from epoch to epoch](/figures/3d-machine-intelligence/mid4-epoch-wobble.webp)
*Figure 7. Epoch-to-epoch wobble of the mid4 model in four seeds. The top is the rollout pixel ratio of the four trained sizes (1 is real) and the bottom is u_law at 2.48×. I made this figure during the course.*

**E13. Does it learn a size-conservation law?**

- **Question.** Does the predictor learn a law about size and extrapolate outside the training range? I wrote the hypotheses in a design document before seeing the results.
- **Setup.** I tested a model trained on nine sizes at 0.10×, and a model trained on only the two end sizes at 0.80×.
- **Result.** The 0.10× prediction was drawn at 1.752× the real size (Enc→Dec 1.042), and the pull scattered between 0.194 and 0.756 per checkpoint, so I could not decide either that a law exists or that it does not. Motion was still better than copying outside the range (one-step/copy 0.494–0.609), and the two-end-size model pulled 0.80× toward the nearer end (0.500 and 0.520 of the real size). The large side, 3.0–5.0×, could not be measured because the cloth leaves the image.
- **Interpretation.** Whether a law was learned is undecidable, and filling the gap needs middle sizes. When the gripper's movement was 1–1.5× the training maximum, the predicted movement of the cloth's center followed at 0.880–0.999 of the real one.

### 5. LeHami: a Hamiltonian-structured predictor (Nov 28–Dec 8)

LeHami is a predictor that puts a Hamiltonian structure on the latent dynamics (public repository [rominay/LeHami](https://github.com/rominay/LeHami), Apache-2.0). I tested whether this structure keeps a speed outside the training range, using the PhyWorld parabola data.

**E14. Keeping an out-of-range speed on PhyWorld parabolas**

- **Question.** Training speeds are roughly 1.0–4.0; does the predictor keep a fast ball (real 5.25)? Which encoder does it need?
- **Setup.** PhyWorld data of a ball thrown horizontally (30K for training, 1,056 evaluation videos). I set two gates: does the encoder read the speed from real fast frames (mean at least 4.7, slope at least 0.7), and is the InD one-step prediction right (2.30–2.70, slope at least 0.8)? A fast-ball one-step prediction of at most 4.3 with a slope of at most 0.3 was classified as pulled, and at least 4.7 with a slope of at least 0.5 as follows. The predictors were A (MLP kinetic term), B (quadratic), and C (transformer). The encoders were trained together from scratch (LH-P), started from the LeWM encoder (K2), the LeWM encoder frozen (K5), and DINO-WM's frozen DINOv2 (K6). 2 seeds (1 for C).
- **Result.** One-step prediction of the fast ball (real 5.25, seed 0 / 1):

| Setting | Encoder | A | B | C |
|---|---|---|---|---|
| LH-P | trained together from scratch | gate fail | gate fail | gate fail |
| K2 | start from LeWM, trained together | follows (5.97, 5.21) | follows (6.16, 6.12) | gate fail |
| K5 | LeWM frozen | between (5.08, 4.69) | follows (5.82, 5.74) | gate fail |
| K6 | DINOv2 frozen, CLS | gate fail | between (4.49, 4.44) | not run |
| K6 | DINOv2 frozen, patch mean | pulled (3.38, 3.46) | between (4.69, 4.61) | not run |
| Reference | DINO-WM 4.00, LeWM 3.05–3.39 (both pulled) | | | |

- **Interpretation.** The LeHami predictors keep an out-of-range speed on top of a LeWM encoder trained on the same data, did not even pass the InD gate when trained together from scratch, and kept only part of it on DINOv2 (B reached 4.44–4.69, above DINO-WM's 4.00). The repository interprets the predictor's form as setting the direction of the pull and the latent layout as setting how much is carried, but says this is not confirmed. The limits are one dataset with a single ball, 2 seeds, and one checkpoint.

**E15. Decomposing the K6 projector**

- **Question.** Is the partial speed retention of K6's mean-B due to the learned projector and SIGReg?
- **Setup.** 2 mean-B seeds, one checkpoint, comparing variants that change the projector and the regularization one at a time.
- **Result.** Against the reference (learned nonlinear projector and SIGReg) with fast-ball predictions of 4.69 and 4.61, no projector gave 2.76 and 2.87, no SIGReg 0.75 and 0.75, a frozen random projector 1.87 and 1.97, and a learned linear projector 3.79 and 3.86; none of the variants passed the InD gate.
- **Interpretation.** K6 learns in-range motion and pulls the fast ball less only when both a learned nonlinear projector and SIGReg are present. I could not decide how much the learned parts contribute (H-learn undecided), and there is a single checkpoint and a confound that the dimension also changes in the no-projector variant.

<video controls muted loop playsinline preload="none" poster="/figures/3d-machine-intelligence/lehami-rollout-poster.webp" width="1176" height="504" aria-label="A video placing side by side the ball positions predicted by the ground truth, DINO-WM, DINOv2+LeHami, LeWM, and LeWM+LeHami in three videos of a horizontally thrown ball (InD speed 2.40, slow 0.43, fast 5.20)">
  <source src="/figures/3d-machine-intelligence/lehami-rollout-grid.mp4" type="video/mp4">
</video>

*Video 1. Rollouts of PhyWorld parabolas. The rows are InD speed 2.40, slow 0.43, and fast 5.20, and the columns are ground truth, DINO-WM, DINOv2+LeHami A and B, LeWM, and LeWM+LeHami A and B. The balls are drawn from values read from the latent variables, and the frame marks the model nearest the ground truth. From `assets/lehami_rollout_grid.gif` on `hanbin5/lehami-phyworld`.*

### 6. PT-C: the experiments that led to PhD-WM (Dec 7–11)

PT-C treats each of the 196 patch tokens of the same frozen DINOv2 as a state q with a momentum p, and a transformer predicts the changes of both. p is the temporal derivative of q (a causal Savitzky–Golay filter), and the form is free, without a Hamiltonian or symplectic structure. No document explains the abbreviation. The main result (losing less size than DINO-WM on unseen large cloth) and the limits are in the [PhD-WM post](/en/posts/phd-wm/), so below I list only the experiments and verdicts on the way there. Each result document wrote its hypotheses and verdict rules before the results, and marks the ones chosen after seeing them.

**E16. Which form trains, and is the training recipe the cause?**

- **Question.** Which patch-form predictor passes the gates (decoder size reproduction, size error, one-step error)? Is the gain due to the form or to how rollouts are trained?
- **Setup.** With nine sizes and 2 seeds, I compared the Hamiltonian forms A and B, the free form C, and variants that use a single vector instead of patches. Then I trained the same form with teacher forcing to separate the form from the training recipe.
- **Result.** One-step error (copy as 1) failed the gate for PT-A at 1.034–1.056 and PT-B at 1.505–4.474, and only the free-form PT-C passed, at 0.672–0.770. To separate where the gain comes from, I built a model M, which is the DINO-WM form trained with PT-C's recipe. At 4.2× the gain was on the form side (the PT-C vs M difference D_form 0.105–0.139), and at 2.00× it was on the recipe side (the DINO-WM vs M difference D_way 0.183–0.232). D is the difference in how little the size was pulled, larger meaning PT-C is better, with 3 seeds.
- **Interpretation.** I decided to write "a model trained with PT-C's recipe" instead of "PT-C is better," and I retracted the claim that the gain grows as the training range narrows, because a follow-up with two sizes (0.80 and 1.25×) did not show a consistent increase.

**E17. Mechanism checks and negative results**

| Experiment | Result | Verdict |
|---|---|---|
| Local transport (locality) | 3×3 local attention moves the cloth less, but the repository does not call it locality | false |
| Does the direction of p carry information? | cos(Δq, p) 0.059 at 4.2×, 0.326 for real | false |
| Velocity-dependent force, rollout training | do not explain the gain | false |
| Does p read the size? | linear probe R² 0.10 (0.94 for q) | false |
| Long rollout (50 steps) | two seeds failed the in-range gate (0.33, 0.30) | undecided |
| A different integrator (LDR) | PhyWorld 0/5 (3.29, real 5.25), cloth mid4 0/5 | negative |
| p as state or as an auxiliary loss | after bias correction the two do not differ | undecided |
| Sand scene matched to ACWM Push Sand | all 17 candidate scenes failed the gates, nothing trained | stopped |
| ACWM Pour Water original | all four rows failed the one-step gate | not used as an ACWM result |

- **Interpretation.** I refuted the hypotheses one by one and still could not explain the cause of the gain. The analysis that the limits section of the [PhD-WM post](/en/posts/phd-wm/) mentions is this table. Training on several amounts of sand raised the retention of the sand amount from 0.539 to 0.841 for DINO-WM and from 0.641 to 0.909 for PT-C, so the breadth of the training data (+0.27–0.30) mattered more than changing the model (+0.07–0.10). The copy baseline is already 0.927, so there was little room for improvement.

**E18. PushT planning**

- **Setup.** CEM, one seed, preliminary results. This is a planning test with longer goal distances (25, 50, and 75 steps), not an out-of-range test.
- **Result.** Success was 0.84 (42/50) against 0.72 (36/50) for DINO-WM under the same setup at 25 steps, 0.40 (12/30) against 0.17 (5/30) at 50 steps, and 0.20 (4/20) against 0.00 (0/20) at 75 steps. The one-step open-loop error was worse for PT-C (0.143 against 0.071). The PT-C form trained with teacher forcing got 0.64, 0.27, and 0.00.
- **Interpretation.** The difference looks larger at longer distances, but it is a single seed and a preliminary result.

**E19. C4 and the full-scale run (team work)**

C4 is a PT-C variant that updates the latent space with a local quadratic chart. A teammate implemented it and recorded the pilot in issue #14. What I did was the run-helper code (c4_fast). Running 61,170 steps on CPU would take about 3,100 hours, so I fixed it three times so the GPU picks the same neighbors as the CPU, bringing it to 2.198 s/step, about 37 hours. The full-scale run on an outside GPU hit the instability rule and stopped at step 2,800, and the issue records that H-C4 is false at seed 0 and that it will not be rerun. There is no full-scale C4 result.

## Limits and negative results

- All the experiments are simulations (PyFleX, ACWM-Phys, PhyWorld, PushT) and most have 1–3 seeds. Retraining the same setup sometimes changes the result by 12–17%, so small differences cannot be interpreted.
- I did not reproduce Rope, and Wall open-loop CEM and PushT GD differed from the paper. The PushT long goals, the DINO-WM comparison with an equal training budget, the size-conservation law, long rollouts, and the full-scale C4 result are either not on record or undecidable.
- The numbers of the cloth-size experiments exist only in the issue bodies. The result documents, JSON files, and checkpoints are not in the repository, and the `ood_pull` code was only syntax-checked. The evaluation videos are on Google Drive and I did not check them.
- The cloth-size experiment has nine sizes in one simulated scene, and the large side (3.0–5.0×) could not be measured because the cloth leaves the image.
- I did not present the teammates' work (the Reacher distractors, FNO vs ViT, the longer DINO-WM baseline, C4) or the runs on the outside GPU as my results.

## References

- Repository: [`thread0`](https://github.com/jongmin-s-multicore/thread0). Branches: [`local`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/local), [`pusht-long-horizon`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/pusht-long-horizon), [`occlusion`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/occlusion), [`acwm-phys`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/acwm-phys), [`acwm-baseline`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/acwm-baseline), [`ood-pull`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/ood-pull), [`lehami-phyworld`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/lehami-phyworld), [`ptc-cloth`](https://github.com/jongmin-s-multicore/thread0/tree/hanbin5/ptc-cloth)
- Issues: [#1 PointMaze, PushT, Wall](https://github.com/jongmin-s-multicore/thread0/issues/1) · [#2 Rope, Granular](https://github.com/jongmin-s-multicore/thread0/issues/2) · [#5 camera](https://github.com/jongmin-s-multicore/thread0/issues/5) · [#6 ACWM-Phys](https://github.com/jongmin-s-multicore/thread0/issues/6) · [#7 ACWM-DiT-S comparison](https://github.com/jongmin-s-multicore/thread0/issues/7) · [#9 training on small cloth](https://github.com/jongmin-s-multicore/thread0/issues/9) · [#11 cloth size](https://github.com/jongmin-s-multicore/thread0/issues/11)
- Hugging Face: [camera models](https://huggingface.co/hanbin5/dino-wm-camera) · [camera data](https://huggingface.co/datasets/hanbin5/dino-wm-deformable-cam) · [ACWM-Phys models](https://huggingface.co/hanbin5/dino-wm-acwm-phys) · [LeHami experiments](https://huggingface.co/hanbin5/lehami-phyworld) · [cloth-size models](https://huggingface.co/hanbin5/dino-wm-cloth-size) · [PT-C models](https://huggingface.co/hanbin5/ptc-cloth) · [cloth-sim data](https://huggingface.co/datasets/hanbin5/cloth-sim)
- External material: [DINO-WM paper](https://arxiv.org/abs/2411.04983) · [ACWM-Phys paper](https://arxiv.org/abs/2605.08567) · [LeHami](https://github.com/rominay/LeHami) · [PhyWorld data](https://huggingface.co/datasets/magicr/phyworld) · [PyFleX](https://github.com/YunzhuLi/PyFleX)
- Results of the same project: [PhD-WM](/en/posts/phd-wm/)
