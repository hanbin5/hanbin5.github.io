---
title: "Indory: An Indoor Delivery Robot System and Simulation"
dek: "A capstone project that connects an Isaac Sim indoor environment, robot teleoperation data collection, VLA training and validation, and the transmission of camera video and action data together with monitoring and control functions."
date: 2026-12-12T09:00:00+09:00
category: "Log"
readtime: "6 min read"
tags:
  - indory
  - indoor-robot
  - isaac-sim
  - vla
publish: true
---

> [!tldr] At a glance
> Indory is a capstone project that aims at a robot system handling the indoor last-mile delivery leg through autonomous driving.
> I set up the indoor environment for the robot to drive in within NVIDIA Isaac Sim, and I took part in the flow that runs from teleoperation demonstration data on the real robot through to VLA training and validation.
> The system configuration includes a pipeline that sends data from three cameras to an AI server and receives the robot's action data back, along with monitoring and control functions for checking status and controlling the robot.

## Background and goals

Indoor delivery is the process of carrying items to their destination inside a building. Indory is a capstone project that implements a system handling this indoor leg through autonomous robot driving. The scope of the project was to treat the simulation environment, robot operation and data collection, training, and checking the operating status as one workflow rather than finishing each of them separately.

## Project and role

The Indory project is introduced publicly in the `capstone-indory` GitHub organization. Among the organization's public repositories, the `indoors-web` README describes an MVP control web app for indoor delivery robots, built from a React + Tailwind frontend and a Java Spring Boot backend. The public repositories also include a Gazebo Navigation Test, a ROS server, and others. These public READMEs show part of the system configuration.

| Item | Details |
|---|---|
| Project | A capstone covering the simulation, data, training, and operation flow of an indoor delivery robot |
| My scope | Building the Isaac Sim indoor driving environment, collecting demonstration data with a real-robot teleoperation setup, and training and validating the performance of a VLA model on the collected data |
| System connections | A pipeline that sends video data from three cameras to an AI server and receives the robot's action data back, and integration of a control system for status monitoring and control |

Project information and code locations can be found at the [capstone-indory organization](https://github.com/capstone-indory). Preparing the environment in simulation and handling real-robot demonstration data did not end with setting up a virtual environment; they were one part of a flow that continued into training and the operational setup.

## Approach

### Preparing the indoor environment in simulation

I set up the indoor space for the robot to drive in on top of NVIDIA Isaac Sim. The simulation environment serves to prepare the driving space virtually, and it makes it possible to work with the environment during development separately from the demonstration data collected on the real robot.

### Connecting real-robot demonstrations to data

On the real robot, I built a human-operated teleoperation setup and collected demonstration data. The collected demonstrations were used to train a VLA model, and after training I validated the model's performance. Through this flow, the project dealt with the connection between the model that produces robot actions and the real robot environment.

This post does not include the model architecture, the scale and kind of the training data, the training settings, or evaluation metrics and numbers, and it gives no model performance or autonomous driving success rate.

### Round trip of video and action data

On the system side, I designed a pipeline that sends data from three cameras to an AI server and receives the robot's action data back in real time. I also integrated a monitoring and control system so that the robot's status can be checked and the robot controlled. The public `indoors-web` README describes the configuration of an MVP web app that includes an operator dashboard, robot, task, and map lookups, and event and telemetry logs. My own scope is the one listed in the table above.

## Results

What can be summarized as the result of Indory is a system configuration that connects several development stages. I built an indoor simulation, collected data through operating the real robot, and used that data for VLA training and validation. I also worked on the communication pipeline that exchanges camera video and action data, and on the monitoring and control functions.

This post gives no quantitative performance for the integrated system and no delivery success rate. It has no numerical benchmark or real delivery performance, and it does not say that any particular feature has been deployed.

### Demo video

<a class="video-facade" href="https://www.youtube.com/watch?v=DhAfgjuVP2I" data-youtube="DhAfgjuVP2I" data-title="Indory demo video"><img src="/figures/indory/demo-thumb.webp" alt="A frame from the Indory demo video" width="960" height="540" loading="lazy" decoding="async"><span class="video-facade-play" aria-hidden="true"></span><span class="video-facade-label">Play on YouTube</span></a>

## Limitations and open questions

This post does not cover the simulation specifications, the robot hardware configuration, communication latency, how the camera data is processed, the VLA training conditions, or the evaluation results. It gives an overview of the system configuration only and does not compare the performance of each module or the level of field operation.

## References

- [capstone-indory GitHub organization](https://github.com/capstone-indory)
- [Indoory control web repository](https://github.com/capstone-indory/indoors-web)
- [Gazebo Navigation Test repository](https://github.com/capstone-indory/gz-nav-sim)
- [Isaac Sim connection notes](/posts/isaac-sim/) (in Korean)
- [Indory demo video](https://www.youtube.com/watch?v=DhAfgjuVP2I)
