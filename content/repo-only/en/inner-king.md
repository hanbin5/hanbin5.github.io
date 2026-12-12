---
title: "Inner-king: Learning to Cut in a Simulated Kitchen Built from One Cooking Video"
dek: "A pipeline built on SimFoundry rebuilds a simulated kitchen from one cooking video, and a particle-based cutting solver I wrote lets tofu split where the knife passes, so the simulation can generate cutting demonstrations and train robot policies. ACT policies for dicing tofu succeeded in 6 to 22 of 40 episodes on training backgrounds (depending on the wrist-camera setup and training seed) and in 0 of 20 on each of two unseen backgrounds; all results are simulation, with no real-robot evaluation."
date: 2026-12-12T21:30:00+09:00
category: "Log"
readtime: "21 min read"
tags:
  - inner-king
  - capstone
  - robot-learning
  - simulation
publish: true
---

> [!tldr] At a glance
> Problem: In OmniGibson, the simulator this project uses, the SlicingRule swaps food for two pre-made halves when the knife touches it, so the act of cutting itself cannot be learned this way.
> Approach: A pipeline built on NVIDIA's open-source SimFoundry rebuilds a 3D kitchen from one cooking video; a cutting solver I wrote with the material point method (MPM) makes tofu split where the knife passes; policies are then trained on simulated demonstrations.
> Result: In dicing tofu into 16 pieces with the single-arm robot ElRobot, an ACT policy with the new wrist camera succeeded in 22 of 40 episodes on training backgrounds (training seed 0), but the same setup retrained with seed 1 succeeded in 6, and ACT scored 0 of 20 on each of two unseen backgrounds.
> Scope: Everything is simulation, and no policy was evaluated on a real robot. Two policies trained with the same setup differed widely, so the effect of the wrist-camera position is not established, reliable generalization to unseen backgrounds was not established either, and 20 to 40 evaluation episodes cannot separate small differences.

## Problem and goal

This post records Inner-king, a project three of us did as a team in Capstone Design (1) at Chung-Ang University (Fall 2026). What I did is listed in the role section at the end. The numbers and experimental conditions follow the public final report (linked at the end).

Cutting cannot be undone, and a mistake by a robot holding a knife is dangerous, so I wanted to collect cutting practice data in simulation. But in OmniGibson, the simulator this project uses, cutting is handled by a rule called SlicingRule, which swaps the object for two pre-made halves when the knife touches it. The result is the same whatever the object's thickness or the knife's force and motion, so data made with this rule cannot teach how to cut. There is cutting-physics research such as DiSECt (Heiden et al., 2021), which fits knife forces to real data, but it sits outside OmniGibson.

On the other side is Real2Sim: technology that captures a real scene and carries it into a simulated one. SimFoundry (Ranawaka et al., 2026), the base of this project, builds an OmniGibson scene automatically from one video, and its paper reports that success rates in the simulation agree with real-robot results at r = 0.911 across 7 tasks. It handles only rigid and articulated objects, though, and has no cutting task.

So we joined the two. The goal was to make food in a video-built scene cut where the knife passes, to train robot policies on data generated in that simulation, and to find out all the way through how far this works and where it gets stuck. The final task is for ElRobot, a single-arm robot matching the real robot in our lab, to dice tofu into 16 pieces (3 cuts in each of two directions, 6 cuts in all).

## Pipeline: from cooking video to policy

The whole thing has five stages (Figure 1).

<picture>
<source media="(max-width: 799px)" srcset="/figures/inner-king/pipeline-en-mobile.svg" width="360" height="584">
<img src="/figures/inner-king/pipeline-en.svg" alt="A diagram of five stages joined by arrows: cooking video, 3D kitchen rebuild, food simulation, demonstration data, and policy training and evaluation. The food simulation stage is marked as our own implementation, and the 3D kitchen rebuild is marked as built on the public SimFoundry." width="960" height="300" decoding="async">
</picture>

*Figure 1. The project pipeline (a diagram I drew for this post). Stage 3, with the highlighted frame and the "our work" tag, is the cutting solver built for this project; stage 2, tagged "upstream base", builds on NVIDIA's open-source SimFoundry. I also carried out stages 4 and 5, and the policies in stage 5 are existing public models.*

1. **Filming:** a person boiling doenjang-jjigae (a Korean soybean-paste stew) was filmed for 313 seconds with a LiDAR-equipped phone.
2. **3D kitchen rebuild:** this stage builds on SimFoundry. It finds the objects in the video (a VLM, or vision-language model, names them and SAM3 segments each object's region), builds a 3D shape for each (Hunyuan3D generates the shape, then depth information fixes its size, position, and orientation), and estimates mass (volume times a density chosen by the VLM) to produce a simulation scene. Nobody models anything in 3D by hand.
3. **Food simulation:** the tofu in the scene is replaced with a particle model that splits where the knife passes. It uses MPM (the material point method), which computes an object as many small particles, and I implemented this solver myself (next section).
4. **Demonstration data:** scripted cuts are executed in the simulation while camera images and joint motions are recorded. The knife motion is not extracted from human video.
5. **Policy training and evaluation:** policies that look at camera images and move the knife are trained, then evaluated on seeds and backgrounds that were not used in training.

Figures 2 and 3 show the input and the output of stage 2. Both come from the October midterm talk.

![A frame of the filmed video in which the three ingredients on a tray, a cutting board, a knife, a pot with its lid, and a drain stopper are each outlined in a different color.](/figures/inner-king/kitchen-segmentation.webp)

*Figure 2. An example input to stage 2: the objects that the VLM found and SAM3 segmented in one frame of the filmed video (midterm talk).*

![An oblique top-down render of the reconstructed 3D kitchen. A knife on a cutting board, an onion and a green vegetable on a tray, a pot, and a sink are visible, and white gaps remain at the edges.](/figures/inner-king/kitchen-reconstruction.webp)

*Figure 3. A render of the kitchen scene rebuilt with SimFoundry alone (midterm talk, simulation). White gaps and rough surfaces remain at the edges.*

Whether policies are evaluated in scenes made by this pipeline much as they would be in reality was checked at the midterm with DROID, a public dataset of real-robot manipulation. We replayed 3 of its tasks in our rebuilt scenes and ran 4 policies 50 times per task-policy combination; the correlation between the real results and the simulated results was r = 0.938 (the paper's value is 0.948; the image brightness was matched to the DROID footage). This value is a pipeline check: DROID's real-robot recordings were replayed in the simulation to see how closely the real and simulated results move together. It is not a reconstruction accuracy, that is, it does not say how closely a rebuilt scene resembles the real one.

## Tofu that splits where the knife passes: the MPM solver I built

I implemented the tofu-cutting part myself, because the Isaac Sim environment could not cut soft objects realistically.

MPM (Material Point Method) divides an object into small particles. Each particle remembers its mass, velocity, and how much it is deformed, and a virtual grid fixed in space gathers the forces from nearby particles to decide the next motion. I followed MLS-MPM (Hu et al., 2018) and took the material values for firm tofu from St. Pierre et al. (2024).

The cutting rule is this: particles on the two sides separate along the surface the knife has passed, but only if the knife presses harder than the tofu can resist. At every step the solver computes the force the knife applies to the tofu and returns the reaction to the robot arm, so the result depends on how the knife moves. Lowering the knife onto the same tofu at the same speed while changing only the style of cutting shows the difference (Videos 1 and 2).

<video controls muted loop playsinline preload="none" poster="/figures/inner-king/mpm-press-poster.webp" width="540" height="304" aria-label="A simulation video in which a knife comes straight down onto a tofu block on a wooden cutting board and presses. Time, knife force, and piece count are shown at the top of the frame, and the tofu stays in one piece.">
  <source src="/figures/inner-king/mpm-press.mp4" type="video/mp4">
</video>

*Video 1. Press-down. The knife is pushed straight down from above. The mean knife force was 0.26 N, yet 1.9 mm was left uncut and the tofu ended as one piece. A simulation from the midterm talk; the overlay at the top shows time, knife force (Fz), and number of pieces.*

<video controls muted loop playsinline preload="none" poster="/figures/inner-king/mpm-slice-poster.webp" width="540" height="304" aria-label="A simulation video of a knife slicing a tofu block on a wooden cutting board with a pushing motion. Time, knife force, and piece count are shown at the top of the frame, and the tofu splits into two pieces.">
  <source src="/figures/inner-king/mpm-slice.mp4" type="video/mp4">
</video>

*Video 2. Push-slice. The same tofu is cut at the same descent speed, but the knife is pushed forward as it cuts. The mean knife force is about 0.061 N (about a quarter of the press-down value), and the tofu ends as two pieces. A simulation from the midterm talk.*

Press-down left the tofu in one piece even at a mean knife force of 0.26 N, while push-slicing split it into two pieces at about 0.061 N. These forces are values computed by the simulator, not calibrated measurements of the force needed to cut real food. All this confirms is that the tendency for push-slicing to take less force also shows up inside this solver.

Figure 4 shows the result of dicing tofu with 4+4 cuts into 25 pieces with the same solver.

![A particle rendering of tofu cut into 25 pieces, seen obliquely from above. Each piece is colored differently in red, orange, yellow, green, blue, and purple.](/figures/inner-king/mpm-tofu-25-pieces.webp)

*Figure 4. MPM tofu after dicing. 78,080 particles, colored per piece (midterm talk, simulation).*

Demonstrations are produced on this solver with scripted motions. Video 3 is the Franka robot-arm demo from the midterm. The two right-hand views are the front camera and the wrist camera (a camera mounted on the robot's wrist that looks toward the knife), which are the policy's inputs.

<video controls muted loop playsinline preload="none" poster="/figures/inner-king/hover-dice-demo-poster.webp" width="800" height="494" aria-label="A simulation video in which a Franka robot arm dices a tofu block on a cutting board with a knife in the rebuilt kitchen. The left shows the whole scene, and the two right-hand views are the wrist camera and the front camera.">
  <source src="/figures/inner-king/hover-dice-demo.mp4" type="video/mp4">
</video>

*Video 3. A demonstration from the midterm stage. The Franka arm cuts the tofu in the rebuilt kitchen with scripted 4+4 cuts into 25 pieces (simulation, 2x speed). This is not the final task's ElRobot.*

At the midterm I recorded 180 scripted cuts this way and trained an ACT policy on them. ACT (Action Chunking with Transformers, Zhao et al., 2023) is a policy model that looks at camera images and predicts several steps of actions at once. The policy took only camera images as input and was asked to cut tofu once in each of 50 layouts of the LiDAR-rebuilt kitchen that were not in training. Success meant the tofu was cut all the way through into two pieces, with the smaller piece at least 20%, and the result was 45 of 50 (90%). Replaying the same motion without looking at the tofu gave 1/50, a policy that is given the tofu position directly gave 49/50, and the scripted motion itself gave 50/50; all 5 failures were under-cuts that only shaved a thin sliver off the edge. This 45/50 is a single-cut result for the Franka robot, and it cannot be compared with the ElRobot dicing results below, because both the robot and the task differ.

## The final task: dicing tofu into 16 pieces with a single-arm ElRobot

For the final stage we changed the robot and the task. A single-arm ElRobot, matching the real robot in our lab, dices tofu into 16 pieces: 3 cuts in one direction, then 3 cuts in the other direction, 6 cuts in all.

One attempt is called an episode. Each episode carries a seed (the starting value of a random number generator) that sets its random initial state, and the value I change when I rerun training with the same setup is called the training seed. An episode counts as a success only if it satisfies all of the following; this criterion was fixed before the evaluation.

1. **Cut:** exactly the planned number of cuts, every cut going all the way down, and a piece count of at least 90% of what the grid predicts.
2. **Knife kept:** the knife does not slip out of the hand and the physics calculation does not blow up.
3. **Safety:** the distance between the knife and the robot itself, the cameras, or the pedestal never reaches 0 mm (contact).

## Can the arm reach? The reachability experiment and its negative result

ElRobot is a small arm, so even a slight shift of the tofu position can push a joint against its limit and leave some cutting poses unreachable. I tried two things.

- **Attempt 1:** I re-searched, by rule, the position and height of the pedestal the robot sits on. The start-pose check passed in 88 of 100 trials, so I adopted this approach.
- **Attempt 2:** in a configuration matched to the real robot's recording (the real knife and its mounting position, no pedestal, cutting in two directions), I built a table to look for placements the arm can reach. I recomputed it each time I tightened the table's assumptions toward actual execution.

| **Assumption** | **Placements passing** |
|---|---:|
| Optimistic assumptions (board height 0.012 m, cut spacing ±21 mm) | 3/975 |
| Same assumptions as actual execution | 0 |
| Evaluated with real object bounds and moved positions | 0/975 |
| Dense search around the nearest candidates, two backgrounds | 0/1318 |
| Including obstacles and tofu positions, no early stopping | 0/1318 |

The 3 in the first row was an illusion created by optimistic assumptions. The 0/1318 in the last row is the count when a single placement must satisfy all of these at once: four cuts (in two directions), three tofu positions, two backgrounds, and the approach motion. Adding the conditions one at a time gives the following (out of the 1224 candidates that passed the start-pose check).

- A mesh background, tofu middle position only: 173/1224. This count rests on the assumption that the position the tofu will be moved to is predicted exactly.
- A mesh background, all three tofu positions: 1.
- Two backgrounds (A mesh and P1), all three positions: 0.

On the P1 background the tofu has to be moved 4–8 cm to avoid the obstacle, and at those positions 1167 of the 1224 candidates failed IK (inverse kinematics: working backward from a target for the end effector to the joint angles). Even the closest candidate fell short of the criteria, with a joint margin of 0.00033 rad (criterion 0.009346 rad) and a clearance between the knife and the robot itself of 8.574 mm (criterion 10 mm). The knife-distance criterion is the same value used to stop the robot during execution, so I did not relax it.

This result does not mean that mounting the real knife is impossible; it means that no placement passed under the current design, which requires all the conditions together. On December 10 the team shelved this configuration and decided to keep the earlier approach (16 pieces on the pedestal, demonstration acceptance of 75–88%) and move only the wrist camera to the real position.

## A wrist camera at the same position as on the real robot

The policy receives two camera streams: a top camera that looks down at the workbench and a wrist camera on the robot's wrist. The simulated wrist camera initially differed from the real robot's mounting. I matched it to the real mount values (focal length 17.07 mm), rendering at 448×252 and cropping to 224×224. Along the way I fixed the following.

- **Render lag:** the frame was drawn one beat late, so the wrist video lagged the motion. Fixing the synchronization code had no effect; running the render 16 times solved it (agreement measured by IoU went from 0.000 and 0.072 to 1.000 for both).
- **Field of view:** the option that renders with the real mount values also changed the aspect ratio of the top camera's image. I caught this from the ratio gap (1.36 versus 1.78) and added a separate option that applies to the wrist only.
- **White blotches:** the white blotches in the top-camera image were the simulator's white floor plate showing through beneath the scan. Turning the plate off cut the white share from 14.5% to 0% on one background and from 45.9% to 7.3% on the other.
- **Knife appearance:** the knife looked flat in the wrist view, so I adopted a variant (v5b) that changes only the reflections; the knife's high-frequency measure went from 0.14 to 6.21. I could not establish what effect this change has on the policy.

Some things were not adopted. The plan to widen the lighting range with an achromatic sky had a color-temperature-difference ratio of 0.858, below the criterion of 1.5, and the automatic measurement of the knife's width gave 17.7 px in one frame against 63.5 px read by eye, so I replaced it with an interval read by eye (used only in the shelved real-fit configuration).

![A 2×2 figure with two real wrist-camera frames (left column) and two simulated wrist-camera frames rendered from the same poses (right column). The knife and the two gripper fingers are visible in the center of the frames.](/figures/inner-king/wrist-real-vs-sim.webp)

*Figure 5. The real wrist camera (left column, a real-robot recording from December 8) and the simulated wrist camera (right column), seen from the same pose. Top and bottom are two different frames (final report, Figure 2).*

![Two rows of simulated frames rendering the same dicing demonstration from seven moments. The new wrist camera in the top row looks down at the top of the tofu along the blade, and the old wrist camera in the bottom row sees the knife and the tofu obliquely.](/figures/inner-king/wrist-old-vs-new.webp)

*Figure 6. Simulation frames of the same demonstration rendered with the two wrist cameras (final report, Figure 3). The top row is the new wrist camera (at the real mounting position) and the bottom row is the old one. The English text inside the figure is render-configuration names.*

The old-versus-new wrist comparison changes only the wrist camera. The top camera, knife, pedestal, background, lighting, ACT at 100k steps, and evaluation seeds are the same, and most demonstrations use the same seeds as well (some seeds rejected under the old setup were accepted with the new wrist).

## Faster demonstrations with the same results

With the new wrist camera I had to regenerate 156 demonstrations (75 for training and 3 for checking per background). Each takes about 190 seconds, which is about 8.2 hours on one server, so I split the work across 3 RTX 3060 12 GB servers, which together produced about 51 demonstrations per hour. Before adding servers I checked that 30 plan files were byte-for-byte identical across servers (30/30). On a new server only the render of the first scene came out different (a difference of 1.05–1.73, versus 0.04–0.08 when rendered again), so I set that scene to be discarded.

This gave 78 accepted demonstrations per background, with 4 rejections on A mesh and 10 on P1. Because the old accepted seeds were run first, I do not compare this with the earlier demonstration acceptance rate (88%). I have not yet checked whether the accept and reject verdicts agree across servers.

## Training and evaluation protocol

- **Data:** ElRobot demonstrations recorded at 10 fps. Each contains the state and action of 7 joints plus top-camera (224×304) and wrist-camera (224×224) images, and training uses 75 demonstrations per background.
- **Training backgrounds:** A mesh (the rebuilt kitchen mesh) and P1 (the A kitchen background with an obstacle).
- **Unseen backgrounds (never present in the training data):** B (an office desk) and D′ (a DROID lab).
- **Policies:** ACT was trained for 100k steps. Diffusion Policy is a model that generates actions by refining noise step by step. SmolVLA is a small vision-language-action model, fine-tuned from a publicly released pretrained model on the same demonstrations.
- **Evaluation:** 20 episodes per background with seeds not used in training. The two training backgrounds are pooled to n = 40, and each unseen background has n = 20.
- **Statistics:** uncertainty in a success rate is shown as a Wilson 95% interval (a confidence interval for proportions that behaves well with few trials), and the difference between two results is tested with Fisher's exact test (two-sided) p value. A large p means the two results cannot be distinguished from chance variation.

## Results: dicing tofu

Figure 7 shows a policy finishing the 16 pieces.

![The last frame of an ElRobot policy dicing tofu into 16 pieces. On the left, the 4×4 pieces on a tray seen from the top camera; on the right, the pieces seen up close from the wrist camera.](/figures/inner-king/dice-demo-final.webp)

*Figure 7. The last frame of an ACT policy (old wrist camera) finishing the 16-piece dicing on training background A mesh (simulation, final report Figure 4). Left is the top camera and right is the wrist camera; the evaluation seed is 902. It was chosen by a rule set in advance (the smallest successful seed), not by picking a good-looking episode.*

The table below is the whole of the tofu results. Each cell is successes / episodes evaluated.

| **Policy · wrist** | **Training seed** | **Training backgrounds A mesh + P1 (n=40)** | **Unseen B (n=20)** | **Unseen D′ (n=20)** |
|---|---|---:|---:|---:|
| ACT · old wrist | not stated | 17/40 (9+8) | 0/20 | 0/20 |
| ACT · new wrist | 0 | 22/40 (13+9) | 0/20 | 0/20 |
| ACT · new wrist | 1 | 6/40 (2+4) | 0/20 | 0/20 |
| Diffusion Policy · new wrist | not stated | 3/40 (2+1) | 0/20 | 0/20 |
| SmolVLA · new wrist | not stated | 8/40 (6+2) | 2/20 | 0/20 |

The common conditions are ElRobot, dicing tofu into 16 pieces, and simulation. The parentheses in the training-background column give the successes on A mesh and P1 (20 episodes each), and a training seed of "not stated" means the final report does not give the seed. The old-wrist policy was trained on demonstrations made with the old wrist camera and the new-wrist policies on demonstrations made with the new wrist camera; Diffusion Policy and SmolVLA were also trained on new-wrist demonstrations. The evaluation seeds were not used in training.

- **The effect of the wrist-camera position is not established.** The old wrist got 17/40 (Wilson 95% interval 29–58%) and the new wrist with seed 0 got 22/40 (40–69%), so the number went up. But Fisher's exact test gives p = 0.37, so the two policies cannot be told apart (at 40 versus 40, a gap of about 25 percentage points is needed for p < 0.05). Moreover, retraining the same setup with only the training seed changed (seed 1) gave 6/40 (7–29%), and the difference between seed 0 and seed 1 is p = 0.0003. Because results swing this much with the training seed, I cannot call 22/40 an improvement.
- **Post hoc comparisons (not specified in advance):** pooling the two seeds, 28/80, against the old wrist's 17/40 gives p = 0.43, and comparing seed 1 alone with the old wrist gives p = 0.013 (seed 1 lower). I list them for reference only.
- **Unseen backgrounds:** ACT scored 0/20 on both B and D′ with the old wrist, the new wrist seed 0, and the new wrist seed 1. Safety violations were 6 on B and 5 on D′ for the old-wrist policy, and none for the new-wrist policies (seeds 0 and 1).
- **What the failures looked like:** the 18 training-background failures of new-wrist seed 0 were all short cuts, and there was one safety contact (A mesh seed 917, knife and pedestal at 0 mm, in an episode that had already failed). The 34 failures of seed 1 were 31 short cuts and 3 physics blow-ups.
- **Diffusion Policy** got 3/40 (3–20%), lower than ACT seed 0 trained on the same demonstrations (22/40; p = 6.6×10⁻⁶). On D′ there were 4 safety contacts, with the distance between the knife handle and the pedestal reaching 0 mm, all in episodes that had already failed. One P1 episode exceeded the evaluation time limit, left no record, and was counted as a failure.
- **SmolVLA** got 8/40 (10–35%), lower than ACT seed 0 (p = 0.0024). On unseen background B it succeeded in 2/20 episodes (seeds 2900 and 2915), but this cannot be told apart from ACT's 0/20 (B p = 0.49, D′ p = 1.0). 20 episodes cannot separate them, so I do not call this generalization.
- **In short,** even on the backgrounds it was trained on, the best result is 22/40, and reliable generalization to unseen backgrounds was not established.

## Other foods: a box, a rebuilt vegetable, and luncheon meat

To see whether the same approach works beyond tofu, I tried a simpler task on three foods with the same robot, knife, pedestal, and new wrist camera: cut the food twice in one direction into 3 pieces. Success means both cuts are finished, there are 3 pieces, and the knife is not dropped and no safety contact occurs. All of it is simulation, with one background (A mesh), one training seed, ACT at 20k steps, and evaluation on 20 episodes with seeds 900–919. The materials and shapes differ, so I do not compare the foods with each other or with the tofu result, and I list them as bullets instead of a table.

- **Cucumber-material box (a stand-in, a simple substitute for the real object):** not a cucumber shape but a 30×60×15 mm box with the physical properties of cucumber. One pilot episode finished with 3 pieces and a piece-mass ratio of 0.90–1.17, and the peak knife force was 10.1 N (lower than the motor's static record of 18.6 N; the 18.6 N is a static record taken without holding the knife and is not a pass/fail criterion). The policy trained on 78 demonstrations (4 rejected) got 7/20 (Wilson 95% interval 18–57%). All 13 failures were cuts left unfinished or too few pieces: the first unfinished cut was cut 1 in 5 episodes and cut 2 in 8, and over all 20 episodes the piece counts were 1 piece in 5, 2 in 8, and 3 in 7. There were 0 safety contacts. I do not call this a vegetable policy.
- **Rebuilt vegetable (cucumber material):** a 60 mm end piece of the vegetable mesh that SimFoundry rebuilt from the video, given cucumber's physical properties. The vegetable's species was not confirmed, so I call it this. v1 (demonstrations in tofu color) got 16/20 (58–92%), with failed seeds 901, 903, 910, and 916. v2 (material color) got 12/20 (39–78%), and all 8 failures ended as 2 pieces because the second cut was not completed. In a post hoc comparison (not specified in advance), the v1–v2 difference is p = 0.301, so I cannot say there is one. The replay check of the v2 demonstrations (rerunning demonstrations in the simulation before training) failed on the first try; after that, a rule set post hoc (pass at least 2 of 3 repeats) was applied and all 3 repeats passed (3/4 in total).
- **Luncheon meat (ham):** I used the material values a teammate compiled. v1 (tofu color) got 13/20 (43–82%), and all 7 failures were cuts left unfinished or too few pieces. v2 (material color, 75 demonstrations) got 8/20 (22–61%), and all 12 failures were of the same kind. In a post hoc comparison p = 0.205, so I cannot claim a difference between the two appearances.
- All three foods had 0 safety contacts.

For both the rebuilt vegetable and the luncheon meat, v1 is a policy trained on demonstrations that draw the food in tofu color, and v2 is one trained on demonstrations that draw it in the material's color. For both foods the point estimate for v2 is lower. But each condition was trained only once, and for tofu, retraining the same setup with only the seed changed gave 22/40 and 6/40, so I cannot tell whether the difference comes from the color or from the variability of training.

![A top-down simulation view of the 30×60×15 mm cucumber-material box stand-in before cutting (left) and after the scripted cuts left it in 3 pieces (right). The blade is visible at an angle.](/figures/inner-king/veg-standin-before-after.webp)

*Figure 8. The cucumber-material box stand-in before cutting (left) and as 3 pieces after the scripted cuts (right). A simulation frame from one pilot episode (final report, Figure 5).*

![On the left, the rebuilt kitchen seen from the top camera, with small pieces on a cutting board. On the right, the wrist-camera view, showing the board and the pieces in the direction of the blade.](/figures/inner-king/veg-standin-policy.webp)

*Figure 9. An episode in which the cucumber-material box policy succeeded (evaluation seed 901, chosen by the rule as the smallest successful seed). Left is the top camera and right is the wrist camera; simulation (final report, Figure 6).*

## Drawing the cut surface like the real thing: a rendering prototype

Food in the simulation is made of particles, so cut surfaces are drawn roughly. The wrist camera sees these cut surfaces large, so I built a prototype that redraws the particles as 3D Gaussians (a representation that overlays many small, soft points) so the cut surface looks like real flesh (Task D in the final report). It was not used for policy training or evaluation, and I judged only the replayed frames of a single rebuilt-vegetable episode (training seed 0). I also record the failed attempts as they were.

What passed were the criteria that look at geometry, determinism, flicker, and speed.

- **dense:** raising the interior Gaussians from 8,271 to 66,168 narrowed the edge width in the wrist view from 2.56 px to 1.43 px (6/6 passed).
- **causal:** I based the grouping into pieces on the moment the cut starts, and the jump when the grouping changes was at most 0.07 mm (4/4 passed).
- **Difix:** NVIDIA's single-step correction model, applied to the wrist view. 1.49 s per frame and at most 9.26 GB of GPU memory (6/6 passed); it has a non-commercial license, so I used it only for research and evaluation.

These criteria did not judge whether the result got closer to the real thing. Difix only sharpens existing patterns; it did not create the ring pattern of a real cut surface.

What failed is the skin side. The first attempt that colored the cut surface to match a real photo (r2a) failed with a cut-surface metric of 0.689 and a color difference of 8.4, and r2c, which fixed the skin brightness and stripes, also failed with a cut-surface metric of 0.701 (criterion 0.80) and a skin stripe value of 6.88 (criterion 6.37). To the eye it resembled the real outer ring, but it did not clear the criteria set in advance, so I count it as a failure. After that, a diagnosis to find the cause of the skin blotchiness did not confirm its hypothesis (nothing was fixed), and attempts to fix the skin followed. In all I made 12 attempts, counting the diagnosis (the last two stages with 4 settings each), and none passed all 17 pre-set items.

The attempt that cleared the most (fit r3d) passed 15 of the 17. It met the skin brightness of 21.8 (target 23.69 or less) and the interior-Gaussian share of 0.060 (target 0.10 or less), its cut-surface metric of 0.944 was higher than dense's 0.855, and PSNR rose by 2.2–3.4 dB on 4 views held out of the fitting. What remains is the far-zone skin brightness exceeding its upper bound (22.70 against 22.55) and the skin blotchiness of 8.10 (target 6.37). The post hoc diagnosis was that the reference values were set from a flat, patternless color, so the more faithfully the rebuilt texture's pattern is followed, the further it departs from the criteria. Flattening the skin color brings the blotchiness to 5.43, which passes, but the brightness drops to 17.18, below the lower bound of 17.69. I did not try to pass the criteria by flattening out the pattern.

![A comparison figure with three moments of the same wrist view (ticks 80, 123, and 129) as rows and, as columns, the existing material-color points, dense, and dense with a single-step correction (Difix). At the top right is a photo of the real cut surface taken from the same video.](/figures/inner-king/taskD-skin-candidates.webp)

*Figure 10. Three moments of the wrist view in one rebuilt-vegetable episode (simulation render, final report Figure 7). The columns are, from the left, the existing material-color points, dense, and dense with single-step correction (Difix); the top right is the real cut surface from the same video. The labels inside the figure are in Korean.*

There is a cost, too. Drawing one tick went from 0.13 s to 0.54 s (CPU, 2 cores), and Difix adds about 3.2 minutes per episode (130 ticks), for the wrist view only. The limits are 1 episode, Difix on the wrist view only, and the position of the cut surface still being at the simulation-particle resolution (2 mm). What I can say now is only that this rendering does not break the scene; I cannot say it is closer to the real thing.

## Limits and negative results

- All results are simulation. I evaluated no policy on the real ElRobot with real tofu or cucumber, and I never evaluated a policy trained in simulation by transferring it to a real robot.
- Reliable generalization to unseen backgrounds was not established. ACT scored 0/20 on both B and D′ with both seeds, and SmolVLA scored 2/20 on B but could not be told apart from ACT. Diffusion Policy had 4 safety violations in 20 episodes on D′ (the knife handle touching the pedestal).
- A new-wrist policy retrained with the same setup differed widely, at 22/40 and 6/40. The result of one training seed cannot be used to judge a policy, and I could not establish the effect of the wrist-camera position either.
- With 20 evaluation episodes per background, small differences cannot be separated.
- The knife mounting matched to the real robot's recording was shelved, because no placement passed under the current design that requires all the conditions together.
- Demonstrations are made with scripted cuts. The goal of turning knife motion in human video into robot demonstrations stopped at the midterm, where one scene was rebuilt and reproduced with the Franka.
- The mass the pipeline estimates can differ from the real one (tofu 124 g; a real block is about 300 g).
- The other-food experiments use one background and one training seed, and the cucumber-material box is not a cucumber shape. Knife-force values such as 18.6 N are static records taken without holding the knife; they are records, not pass/fail criteria.
- The rendering prototype judged only one episode and did not judge whether it is closer to the real thing. The skin remained blotchier than the real one.
- Of the four goals set at the midterm, a realistic kitchen with vegetable data and realistic cutting for each vegetable were only partly achieved, and turning knife trajectories in human video into demonstrations and real-robot evaluation of one policy across several vegetables were not achieved.

## Next steps

These are plans that are not done yet.

- Finish the write-up of the new-wrist policy evaluation
- Generalization to unseen backgrounds
- Moving the cucumber to ElRobot (from the box stand-in to a real cucumber shape)
- Evaluation on the real ElRobot

## The team and my role

This was a three-person team project for Capstone Design (1) at Chung-Ang University. What I did:

- I connected the SimFoundry-based pipeline that builds a simulated scene from a cooking video to this project's simulation and policy learning.
- I built the tofu MPM cutting solver and the simulator-side demonstrations on top of it.
- I was in charge of demonstration generation (including distributing it across servers).
- I was in charge of policy training and evaluation (ACT, Diffusion Policy, SmolVLA, and the other-food experiments).
- I built the cut-surface rendering prototype.

I did this project together with two teammates, and this post covers the parts I worked on. I am grateful to them both.

## References

- [Public repository inner-king/innerinner](https://github.com/inner-king/innerinner) (a fork of NVlabs/SimFoundry, Apache-2.0)
- [Final report, public version (Korean)](https://github.com/inner-king/innerinner/blob/7032a8bba45676a67445062787d88045eab8be4f/docs/FINAL_2026-12/FINAL_REPORT_public_ko.md)
- [Simulated cutting demonstration dataset (Hugging Face)](https://huggingface.co/datasets/hanbin5/innerking-sim-cutting-demos)
- [Trained policy checkpoints (Hugging Face)](https://huggingface.co/hanbin5/innerking-sim-cutting-policies)

Cited research:

- Ranawaka et al., 2026. [SimFoundry: Modular and Automated Scene Generation for Policy Learning and Evaluation](https://arxiv.org/abs/2606.28276). arXiv:2606.28276.
- Heiden et al., 2021. [DiSECt: A Differentiable Simulation Engine for Autonomous Robotic Cutting](https://doi.org/10.15607/rss.2021.xvii.067). RSS.
- Hu et al., 2018. [A Moving Least Squares Material Point Method with Displacement Discontinuity and Two-Way Rigid Body Coupling](https://doi.org/10.1145/3197517.3201293). ACM TOG 37(4).
- St. Pierre et al., 2024. [The mechanical and sensory signature of plant-based and animal meat](https://doi.org/10.1038/s41538-024-00330-6). npj Science of Food 8, 94.
- Zhao et al., 2023. [Learning Fine-Grained Bimanual Manipulation with Low-Cost Hardware (ACT)](https://arxiv.org/abs/2304.13705). arXiv:2304.13705.
- Shukor et al., 2025. [SmolVLA: A Vision-Language-Action Model for Affordable and Efficient Robotics](https://arxiv.org/abs/2506.01844). arXiv:2506.01844.
