---
title: "PhD-WM: A World Model Using Patch-level Dynamics Latents"
dek: "This project built a world model that adds dynamics latents, obtained from temporal changes, to frozen DINOv2 visual features to predict deformable-object and particle scenes outside the training distribution."
date: 2026-12-12T09:07:00+09:00
category: "Log"
readtime: "10 min read"
tags:
  - phd-wm
  - world-model
  - dino-wm
  - robotics
publish: true
---

> [!tldr] At a glance
> PhD-WM is a world model that uses the patch features of a frozen DINOv2 as its visual state and also predicts a dynamics latent obtained from the temporal derivative of those features.
> The team evaluated the model on the deformable-object and particle scenes of ACWM-Phys and on PushT planning. It showed better numbers than the baseline model for large-cloth size prediction and for some planning results, but these results are empirical observations that depend on the experimental setup and a limited number of seeds.
> I worked on the problem formulation, investigating the predictor's limits and forming hypotheses, the physics-centered experiments that led to the core architecture, and the GPU experiments. I limited my description of my role to what can be confirmed from the report's Author Contributions and from PRs in the public repository.
> The public materials currently consist of a project page and a PDF; no arXiv ID, DOI, or conference publication information has been confirmed.

## Background and goals

A world model predicts how the environment will change from the current observation and action, and a planning algorithm uses that prediction to choose actions. A plausible-looking generated image does not mean the model has the physical state right. In particular, when the model meets a size or physical quantity it did not see during training, its predictions can revert to what looks familiar from the training distribution, or errors can accumulate over a long rollout.

Physics-based models address this by making structure explicit, such as positions, velocities, and equations, but a world model that receives only video does not know such quantities directly. The question of PhD-WM was how to represent dynamics while keeping the strong visual representation obtained from images. The project proposes keeping the patch features of a frozen DINOv2 as the visual state, building a dynamics latent from the temporal change of each patch, and predicting the two representations together.

PhD-WM was carried out as the Team 06, Task T12 project of the **CSE 59358-01 3D Machine Intelligence** course. The paper title is *PhD-WM: Patch-level phase-space Dynamics World Model*, and the public repository calls the model PT-C. The “CVPR 2027” mark is only a manuscript template setting; it does not mean a conference presentation or publication that can be confirmed from the public materials.

## Project and team

| Who | Contribution that can be confirmed |
|---|---|
| The whole team | Implemented the proposed patch-level state and residual Transformer predictor, and evaluated it on OoD experiments for cloth size, pour water, and push sand, and on PushT planning. The paper lays out the experiment design, numbers, ablations, and limitations. |
| What I did | The paper's Author Contributions section records that I formulated the problem, examined the model's limits with a larger predictor and longer training, developed the physics-centered experiments and hypotheses that led to the core architecture, and ran the GPU experiments. PR #1 and #2 in the public `paper` repository show the document history of my writing and revising the experiment results and the appendix. |

The model and experiment code are in the public repository [`PhD-WM`](https://github.com/jongmin-s-multicore/PhD-WM), and the report manuscript is in a separate [`paper` repository](https://github.com/jongmin-s-multicore/paper). The implementation reorganizes DINO-WM-based code into per-experiment folders and shared model code. Of the data and checkpoints, the ones that are public can be found on Hugging Face: the [PT-C model repository](https://huggingface.co/hanbin5/ptc-cloth), the [cloth-sim dataset](https://huggingface.co/datasets/hanbin5/cloth-sim), and the [cloth-sim-eval dataset](https://huggingface.co/datasets/hanbin5/cloth-sim-eval).

## Approach

### Visual state and dynamics state

Each video frame passes through a frozen DINOv2 ViT-S/14 encoder. The patch features produced by the encoder, standardized with training-data statistics, are the visual latent $q$. The dynamics latent $p$ is initialized by computing the temporal change of $q$ for each patch with a causal Savitzky–Golay derivative. This design does not feed in an explicit velocity sensor or scene-specific physics equations; it treats the rate of change of the image representation as part of the state.

For each patch, the model concatenates $q$, $p$, and the action embedding to form its input. The action is embedded with a 1D convolution, and the residual Transformer, while looking at the interactions between patches, outputs the changes $\Delta q$ and $\Delta p$ of the two latents. The next state is obtained by adding these changes to the existing values. So rather than forcing the model to follow a particular Hamiltonian or physical law, it is designed to learn complex interactions within the patch features.

Training is autoregressive: the model feeds its own outputs back in and predicts 7 steps. The prediction errors of the visual latent and the dynamics latent are each computed as MSE and optimized together. The key settings stated in the paper are 224×224 input, 196 patches, patch feature dimension 384, Transformer depth 6, 16 attention heads, batch size 8, AdamW with learning rate $5\times10^{-5}$, and 61,170 steps. A decoder for inspecting the model's output as images is optional and is not used in backpropagation when training the predictor.

![Method overview showing PhD-WM's patch-level visual and dynamics latents, residual predictor, and training flow](/figures/phd-wm/method-overview.webp)
*Figure 1. The structure builds a visual latent and a temporal-derivative-based dynamics latent from frozen DINOv2 features, and a residual Transformer updates the two states together.*

### Evaluation setup

The main OoD evaluations were run on Cloth Move and Pour Water from ACWM-Phys, and on a Push Sand scene built directly in PyFleX. For the Cloth Size experiment, cloth data with varied sizes was generated in PyFleX; training used 0.60, 0.80, 1.25, and 1.60 times the default size, and evaluation used 0.10, 0.26, 0.40, 2.00, 2.48, and 4.2 times. The cloth-size metric $u$ measures how far the size predicted in the rollout moves from the true OoD size toward the nearest training size; 0 means the true size is kept, and 1 means it has moved all the way to the nearest training size.

All the main compared models share the same frozen DINOv2 ViT-S/14 encoder. DINO-WM was compared under two training conditions, teacher-forced and autoregressive training, and PhD-WM was also evaluated with both training procedures. The averages reported in the Cloth Size table are over 3 seeds and model steps 4–12. The early-fill observation for Pour Water is a post-hoc analysis chosen after looking at the rollouts; the paper states that this result is based on one seed and that the difference in the final amount of water is not clear.

## Results

### Cloth sizes not seen in training

On the 2.00×, 2.48×, and 4.2× cloths, which were not used in training, PhD-WM's autoregressive $u$ was 0.132, 0.149, and 0.186, respectively. DINO-WM's teacher-forced values in the same order were 0.361, 0.281, and 0.296. The paper therefore reports that PhD-WM's $u$ was 63%, 47%, and 37% lower, respectively, under these conditions. However, in the comparison where DINO-WM is also trained autoregressively, the difference at 2.00× and 2.48× is under 0.05, so an improvement of the same size was not confirmed under every condition.

![Ratio of the size predicted in each model's rollout for cloth sizes outside the training range](/figures/phd-wm/size-readout.webp)
*Figure 2. The training sizes are 0.60–1.60×; the graph shows the relationship between the cloth pixel count in the rollout and the true size for sizes not used in training. The main averages are over 3 seeds and model steps 4–12.*

In the qualitative comparison on the 4.2× cloth, both DINO-WM settings visibly predict a smaller cloth in the rollout, while PhD-WM keeps more of the cloth region. This figure is an example from a single episode, so it is not a substitute for the quantitative table.

![Comparison of the ground-truth video and model rollouts for one episode of the 4.2× cloth](/figures/phd-wm/cloth-42-rollout.webp)
*Figure 3. A qualitative result comparing a single episode of the 4.2× cloth, which is outside the training size range, at model steps 4, 8, and 12.*

### Water and sand, and component analysis

On the high-water split of Pour Water, the early-fill value, measured before the real stream reaches the target box, was 0.546 for DINO-WM and 0.011 for PhD-WM. The true value is 0.007, and the paper interprets this as an observation that PhD-WM's prediction of when the water arrives is closer to the real one. However, this analysis is a post-hoc observation from one seed. The difference in how well the final amount of water is conserved was not statistically clear, and a tendency for PhD-WM to draw less water overall was also reported.

In the Push Sand OoD evaluation, sand amount retention was 0.641 for PhD-WM and 0.539 for DINO-WM when trained on one amount, and 0.909 and 0.841, respectively, when trained on three amounts. Both conditions were evaluated with 2× the amount, and the autoregressive results are averages over two seeds. However, a simple baseline that just copies the last observed frame scored 0.927. The paper points out that this should be considered together with the fact that the models move less sand than the real scene does.

The ablation on the 4.2× cloth compares the results of adding the residual output, the patch-wise projection, and the dynamics latent one after another. The $u$ of the teacher-forced DINO-WM baseline was 0.296, and applying only autoregressive training gave 0.310. It then went down to 0.233 with the residual output, 0.215 with the patch-wise projection, and 0.186 for PhD-WM, which includes the dynamics latent. These numbers are an ablation of how each design element contributes to the result; no single component is proof of learning general physical laws.

### Planning

PushT planning was evaluated with MPC-CEM. According to the paper, when the goal was 25 steps away the success rate was 0.84 for PhD-WM and 0.72 for DINO-WM, and in the 50-step condition it was 0.40 and 0.17, respectively. In the farthest goal condition, PhD-WM succeeded on 4 of 20 pairs and DINO-WM on 0 of 20. This planning comparison is a one-seed result. In a separate comparison where DINO-WM was given only a one-frame history, with the goal 25 steps away, the results were similar: 41/50 for DINO-WM and 42/50 for PhD-WM.

![Comparison of PushT MPC-CEM success rate by planning distance and visual latent error](/figures/phd-wm/pusht-planning.webp)
*Figure 4. The PushT planning success rates are from one seed; the left shows the 25-step, 50-step, and farther goal conditions, and the right shows the visual latent MSE by rollout step.*

## DINO-WM reproduction

During the same project period, the planning results of the public DINO-WM checkpoints and code were also reproduced. Using the public checkpoints, the MPC-CEM success rates on PointMaze, PushT, and Wall were 1.00, 0.92, and 0.94, respectively, while the original paper reported 0.98, 0.90, and 0.96. All three differences were 0.02, and the repository's experiment log says they are within the binomial standard error for 50 episodes. Rope and Granular, which had no public checkpoint, were trained directly; the Granular Chamfer distance was 0.216, comparable to the paper's 0.26, but Rope was 0.933 and did not reproduce the paper's 0.41.

This reproduction record is not a collection of only the results that favor the model. The Wall success rate of open-loop CEM was lower than the paper's depending on the setting, and the results of training and evaluating Rope directly differed from the baseline paper. The models, data, planning protocol, and the limitations of each result are documented publicly in [issue #1 in `thread0`](https://github.com/jongmin-s-multicore/thread0/issues/1) and [issue #2](https://github.com/jongmin-s-multicore/thread0/issues/2). The experiments from the reproduction up to PhD-WM (camera, ACWM-Phys, cloth size, LeHami, the PT-C mechanism checks) are written up separately in the [3D Machine Intelligence experiment log](/en/posts/3d-machine-intelligence/).

## Limitations and open questions

The paper's results are an empirical evaluation, and it does not offer a theory explaining why the dynamics latent and the residual patch-wise update help OoD prediction. Analyses that looked at locality, velocity dependence, and latent force also did not explain the cause of the gains. The main reported comparisons are concentrated on 9-step rollouts, and in longer rollouts the predicted cloth was observed to blur and fragment. The number of seeds also differs by experiment: 3 for Cloth Size, 2 for Push Sand, and 1 each for Pour Water and PushT.

The current results should therefore be read as observations within a limited simulated environment and evaluation scope. Performance in real environments, stability over longer horizons, and generalization to diverse physical conditions cannot be concluded from this material alone. In addition, the public materials contain no arXiv ID, DOI, or conference acceptance or publication information. What can be confirmed as public right now is the project page and the PDF posted on GitHub.

## References

- [Report PDF](https://github.com/jongmin-s-multicore/paper/blob/main/main.pdf)
- [PhD-WM project page](https://jongmin-s-multicore.github.io/PhD-WM/)
- [PhD-WM code and experiment README](https://github.com/jongmin-s-multicore/PhD-WM)
- [PT-C model and checkpoints](https://huggingface.co/hanbin5/ptc-cloth)
- [cloth-sim dataset](https://huggingface.co/datasets/hanbin5/cloth-sim) · [evaluation dataset](https://huggingface.co/datasets/hanbin5/cloth-sim-eval)
- [ACWM-Phys paper](https://arxiv.org/abs/2605.08567) · [PyFleX](https://github.com/YunzhuLi/PyFleX)
- [DINO-WM paper](https://arxiv.org/abs/2411.04983) · [Reproduction issue #1](https://github.com/jongmin-s-multicore/thread0/issues/1) · [Reproduction issue #2](https://github.com/jongmin-s-multicore/thread0/issues/2)
- Report experiment log: [PR #1 adding Section 4](https://github.com/jongmin-s-multicore/paper/pull/1) · [PR #2 fixing terminology and limitations](https://github.com/jongmin-s-multicore/paper/pull/2)
