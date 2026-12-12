---
title: "Reproducing U-ARE-ME and Analyzing the Limits of Camera Rotation Estimation"
dek: "I reproduced research that estimates camera rotation and uncertainty from a single RGB video under the Manhattan World assumption, and analyzed its instability in segments with fast motion transitions."
date: 2026-12-12T09:01:00+09:00
category: "Log"
readtime: "6 min read"
tags:
  - u-are-me
  - camera-pose
  - uncertainty
  - computer-vision
publish: true
---

> [!tldr] At a glance
> Without camera calibration values or a depth sensor, this research estimates surface normals from a single RGB frame and, using the Manhattan World assumption, jointly optimizes camera rotation and uncertainty on SO(3).
> I reproduced the official implementation to confirm the performance of the original paper, and then looked at the segments of videos with abrupt camera motion transitions where frame-to-frame rotation estimates become unstable.
> I analyzed the magnitude of shaking in relation to rotation estimation error and investigated the conditions under which multi-frame optimization breaks down. I considered Mixture of Manhattan World and motion-blur-based optical flow as extension directions, and I carried them as far as the design stage.

## Background and goals

Camera rotation is a basic element that determines how a scene is observed. However, when estimating orientation from RGB video alone, both the scene structure and the camera motion are reflected in the changes in the video, so it is hard to get stable estimates under fast motion or uncertain structure. U-ARE-ME is a method that estimates camera rotation and its uncertainty using the Manhattan World assumption and single-frame surface normal predictions.

The first goal of the research I took part in was to run the official implementation of the original paper and confirm that it can be reproduced. Next, I looked for the segments in videos with abrupt camera motion transitions where the estimates become unstable, analyzed under what kinds of video shaking the error grows, and considered possible extensions.

## Project and role

| Item | Details |
|---|---|
| Research setting | Spatial Intelligence Lab @ CAU · 2025.09–2026.02 · Undergraduate researcher |
| Research basis | *Uncertainty-Aware Rotation Estimation in Manhattan Environments*, [arXiv:2403.15583](https://arxiv.org/abs/2403.15583) |
| What I did | Reproducing the official implementation and confirming its performance; defining the unstable segments in videos with abrupt motion transitions; designing a metric that quantifies the degree of shaking; and analyzing the relationship between shaking and rotation estimation error, and the conditions under which multi-frame optimization fails |
| Extensions considered | Mixture of Manhattan World, which relaxes the single orthogonal structure assumed for the whole scene into several local orthogonal structures, and optical flow estimation using motion blur. I considered both directions up to the design stage. |

This post summarizes the scope of the reproduction and analysis. It contains no numerical results or additional benchmarks.

## Approach

### Rotation estimation setup in the original paper

The input of U-ARE-ME is a single RGB frame. The system does not depend on camera calibration values or a depth sensor, and it estimates surface normals from the video. It then assumes a Manhattan World and jointly optimizes the camera rotation and uncertainty in the SO(3) rotation space. Reproducing this flow with the official implementation and comparing it with the results of the original paper was the first step.

### Making the unstable segments the object of analysis

After the reproduction, I looked at the segments where rotation estimates shake in videos whose camera motion changes quickly between frames. Instead of looking only at average performance over a whole video, I designed a metric that quantifies video shaking, compared the magnitude of shaking with rotation estimation error, and defined when optimization that uses multiple frames together becomes unstable as an object of analysis.

This analysis is not meant to claim that results were improved; it is a process of isolating the conditions under which the existing assumptions become difficult. On that basis, I considered two extension plans together: relaxing the assumption that the whole scene follows a single orthogonal structure into several local orthogonal structures, and estimating optical flow using motion blur.

### Extension directions considered

The first direction I considered is Mixture of Manhattan World, which allows several local orthogonal structures instead of one global Manhattan World. It is a design idea of not fixing every part of the scene to the same orthogonal structure, and instead representing a different structure for each local region. The second direction is to use motion blur information for optical flow estimation. I considered the possibility of estimating flow better in frames with fast motion transitions. Both approaches are extensions I considered at the design stage, not results for which implementation and performance comparison were completed.

## Results and scope

The results I can currently present publicly are the reproduction of the official implementation, the definition of the unstable segments as the object of analysis, the design of a metric for examining the shaking–error relationship, and the analysis of the conditions under which multi-frame optimization becomes unstable. I confirmed the original paper's performance in the reproduction, but this post has no table of numbers. The two proposed extensions have not been demonstrated experimentally.

## Limitations and open questions

This post does not give the dataset, metric values, number of experiments, or margin of improvement used to reproduce the original paper's results, and it quotes no reproduction numbers or effects of the extension directions. Whether the approaches considered at the design stage actually reduce the unstable segments, and whether they work consistently on scenes with different structures, remain questions that need separate implementation and evaluation.

## References

- [Original paper: Uncertainty-Aware Rotation Estimation in Manhattan Environments](https://arxiv.org/abs/2403.15583)
