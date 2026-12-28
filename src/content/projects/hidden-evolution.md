---
title: "How Should Vision Enter the Language Model? A Comparative Study of Vision Integration Paradigms"
icon: "👀"
# logo: "/projects/hidden-evolution/logo.png"
description: "A study of how different vision integration paradigms behave in VLMs, and how each one transforms the visual representation inside the LLM."
venue: "ICLR 2027 (Main Conference)"
authors:
  - { name: "Wish Suharitdamrong", url: "https://peterwisu.github.io", affiliation: "1" }
  - { name: "Tony Alex", url: "https://www.linkedin.com/in/tony-alex-203b5a114/", affiliation: "1,2" }
  - { name: "Xiatian Zhu", url: "https://www.surrey.ac.uk/people/xiatian-zhu", affiliation: "1,2" }
  - { name: "Muhammad Awais", url: "https://www.surrey.ac.uk/people/muhammad-awais", affiliation: "1,2" }
  - { name: "Sara Atito", url: "https://www.surrey.ac.uk/people/sara-atito", affiliation: "1,2" }
affiliations:
  - name: "Surrey Institute for People-Centred AI, University of Surrey"
    logo: "/logos/pai.png"
    url: "https://www.surrey.ac.uk/artificial-intelligence"
  - name: "Centre for Vision, Speech and Signal Processing (CVSSP), University of Surrey"
    logo: "/logos/cvssp.png"
    url: "https://www.surrey.ac.uk/centre-vision-speech-signal-processing"
    invert: true
    logo_height: 34
paper: "https://arxiv.org/abs/2606.20077"
# repo: "https://github.com/peterwisu/..."
references:
  - text: "Liu, H., Li, C., Wu, Q., Lee, Y. J. <em>Visual Instruction Tuning</em>. NeurIPS, 2023."
    href: "https://arxiv.org/abs/2304.08485"
  - text: "Alayrac, J.-B., Donahue, J., Luc, P., et al. <em>Flamingo: a Visual Language Model for Few-Shot Learning</em>. NeurIPS, 2022."
    href: "https://arxiv.org/abs/2204.14198"
  - text: "Alex, T., Suharitdamrong, W., Atito, S., et al. <em>PAL: Probing Audio Encoders via LLMs</em>. EACL, 2027."
    href: "https://arxiv.org/abs/2506.10423"
  - text: "nostalgebraist. <em>interpreting GPT: the logit lens</em>. LessWrong, 2020."
    href: "https://www.lesswrong.com/posts/AcKRB8wDpdaN6v6ru/interpreting-gpt-the-logit-lens"
  - text: "Krojer, B., Nayak, S., Ma\u00f1as, O., Adlakha, V., Elliott, D., Reddy, S., Mosbach, M. <em>LatentLens: Revealing Highly Interpretable Visual Tokens in LLMs</em>. ICML, 2026."
    href: "https://openreview.net/forum?id=qJFatzEGQc"
date: 2026-06-24
draft: false
---

## Motivation

Visual tokens enter a language model as raw, foreign signals. How they are transformed into meaningful representations and interact with the language inside LLM depends entirely on the integration architecture. Several integratio paradigms exist, from simply concatenating visual tokens into the input sequence to injecting them at intermediate layers for efficient attention computation. Yet, There is little evidence for which paradigm is better, most of existing comparisons vary in training data, token budget, model scale and optimisation. Furthermore, how each paradigm reshapes visual representations across layers remains underexplored.

## Integration Paradigms

<div class="lens-wrap"><div data-arch-root></div></div>

<script src="/projects/hidden-evolution/arch-figure.js" defer></script>

We compare three paradigms, each widely adopted and representative of a distinct
design philosophy for delivering visual context into an LLM.
 
1. **In-context injection** (IN-CT) projects visual features through a connector
   and concatenates them with text at the input, so both pass through the LLM's
   standard transformer blocks together. This is the LLaVA design
   <a href="#ref-1" class="cite">[1]</a>.

2. **Layer-wise gated cross-attention injection** (LW-GC) starts from text alone
   and feeds visual features through a layer-specific connector into a dedicated
   cross-attention block and gated FFN at each layer, both scaled by learnable
   gates initialised at zero. This follows Flamingo
   <a href="#ref-2" class="cite">[2]</a>.

3. **Layer-wise attention injection** (LW-AT) also starts from text alone and
   injects at every layer, but into the keys and values of the LLM's existing
   attention, bypassing the FFN sublayers. It sits between the other two,
   injecting layer by layer like LW-GC while letting visual and text tokens
   interact in standard attention like IN-CT. This follows the LAL design from
   PAL <a href="#ref-3" class="cite">[3]</a>.

All three share the same vision encoder, MLP connector and visual token count,
with no token compression in LW-GC. Data, recipe and optimisation are held fixed
across seven configurations spanning two model families and four scales, so
differences can be attributed to the integration design itself.

## Benchmark Results

<p class="fig-howto"><span class="fig-howto-tag">How to use it</span> It cycles through the setups on its own. Pick one from the list to stop on it, click a method to drop it, hover a benchmark to read every score.</p>

<div class="lens-wrap"><div data-radar-root data-src="/projects/hidden-evolution/data/radar_scores.json"></div></div>

<script src="/projects/hidden-evolution/radar-chart.js" defer></script>

<p class="lens-caption">Twenty benchmarks over five task families, for four integration styles across seven backbones. Radii are normalised within each setup, so compare shapes inside a setup, not radii between setups.</p>

Across twenty benchmarks in five task families, IN-CT achieves the best overall results, followed by LW-AT, while LW-GC lags significantly. The ordering is consistent across single-image, multi-image and video settings. IN-CT and LW-AT stay close on general and knowledge benchmarks and separate most on OCR and video, where LW-GC falls away almost entirely.

## Training without OCR data

If IN-CT's advantage comes from what it does with fine-grained visual detail,
then taking the OCR training data away should cost it more than it costs the
others. We retrain every model without OCR data and measure the change on the
eight benchmarks that are **not** OCR benchmarks.

<div class="lens-wrap"><div data-ocr-root data-src="/projects/hidden-evolution/data/ocr_diff.json"></div></div>

<script src="/projects/hidden-evolution/ocr-diff-chart.js" defer></script>

<p class="lens-caption">Score change when the OCR training data is removed, on the eight non-OCR benchmarks. Left: per benchmark on Qwen-0.5B. Right: the mean change per backbone.</p>

Removing the data affects IN-CT alone. Its scores drop on every backbone, while
the layer-wise models see minimal impact. Since none of these benchmarks involve
reading text, the OCR data was contributing to IN-CT beyond the OCR benchmarks
themselves. The layer-wise models show no comparable dependence on it.

## Analysis

The benchmark results leave a consistent gap between in-context and layer-wise
injection. What causes it? We examine four things inside the LLM. Whether visual
tokens semantically evolve across layers, what visual features they capture,
whether they align with the language representation space, and when the model
uses them during generation.

## Representation evolution across layers

Centered kernel alignment between layers shows two regimes. Under IN-CT, visual
tokens undergo a smooth, uniform transformation across layers, mirroring the
progressive refinement of text tokens, with residual connections keeping each
layer's change incremental. Both layer-wise paradigms show severe
discontinuities instead, because their visual tokens have no residual
connections and each layer receives an independent projection of the original
encoder features. Text tokens behave almost the same under all three, so this is
specific to vision.

Different LLM layers may well require different interpretations of visual
features. What these results show is that the two integration families arrive at
fundamentally different solutions to that problem.

<div class="lens-wrap"><div data-cka-root data-src="/projects/hidden-evolution/data/cka_0p5b.json"></div></div>

<script src="/projects/hidden-evolution/cka-chart.js" defer></script>

<p class="lens-caption">Layer-to-layer similarity on ChartQA, vision tokens on top and text tokens below. The slider sets how far apart the two layers are, so the bottom row is adjacent layers.</p>

## Which visual features survive

<div class="lens-wrap"><div data-fft-root data-src="/projects/hidden-evolution/data/fft_0p5b.json"></div></div>

<script src="/projects/hidden-evolution/fft-chart.js" defer></script>

<p class="lens-caption">Change in log amplitude of the image tokens across layers. Rising means more high-frequency detail. Each panel has its own y range, so read the shape of a curve, not its height.</p>

The frequency view shows which features survive. Under IN-CT the relative log
amplitude rises gradually through the early and middle layers, a progressive
shift toward fine-grained local detail such as texture and edges, which may
explain its advantage on OCR and video. LW-AT fluctuates but stays relatively
stable and lower-frequency on average, and LW-GC oscillates erratically with
no coherent trend, also low-frequency biased. IN-CT then drops sharply in the
final layers, consolidating that fine detail into more abstract, global
representations.

## Modality alignment

Projecting image and text tokens into a shared subspace shows two different
behaviours. Under IN-CT, image tokens already carry semantic structure from
the vision encoder in the early layers, while text tokens have yet to form
meaningful representations. As text acquires semantics in the middle layers,
both modalities occupy narrow cones separated by the modality gap. Deeper in
the network these cones progressively merge, and by the final layers the two
share a representational space. Under the layer-wise paradigms there is no
such convergence, and image representations stay orthogonal to the language
space throughout, which follows from their discontinuous evolution since
nothing there reshapes them toward it.

<div class="lens-wrap"><div data-gap-root data-src="/projects/hidden-evolution/data/pca2d_0p5b.json"></div></div>

<script src="/projects/hidden-evolution/gap-chart.js" defer></script>

<p class="lens-caption">Image (red) and caption (blue) embeddings at each layer, one COCO pair joined by a line. The last panel is the gap itself: it closes under IN-CT, 1.26 to 0.38, and stays flat under LW-AT and LW-GC.</p>

## Inside the patches: a lens viewer

Both lenses read the same object: the hidden state of a single image patch at
a single LLM layer. The **Logit Lens** <a href="#ref-4" class="cite">[4]</a>
decodes that state through the model's own output head and shows the five most
likely vocabulary tokens. The **LatentLens** <a href="#ref-5" class="cite">[5]</a>
does not decode at all; it matches the state by cosine similarity against a bank
of text-token states taken from real captions, and shows the nearest neighbours
together with the caption each one came from.

Reading them side by side is the point. Take the motorcycle engine patch (row
13, column 10) at layer 8 under IN-CT: the Logit Lens top-1 is an unrelated
word piece at 0.14 probability, so the state does not read as language yet,
while the LatentLens top-1 at the same patch is `" engine"` at 0.434
similarity. The information is present and correctly placed before it is
decodable through the vocabulary.

<p class="fig-howto"><span class="fig-howto-tag">How to use it</span> Click a patch on the image, then move the slider through the layers. The comparison underneath shows that same patch under all three paradigms at the same layer.</p>

<div class="lens-wrap"><div data-lens-root data-base="/projects/hidden-evolution/lens"></div></div>

<script src="/projects/hidden-evolution/lens-viewer.js" defer></script>

<p class="lens-caption">Qwen2.5-0.5B-Instruct with SigLIP2-so400m, one model per paradigm, on COCO 2017 captions. Images are 384 x 384, so the 24 x 24 grid matches the model's own patches.</p>

## When the model uses the image

<div class="lens-wrap"><div data-attn-root data-src="/projects/hidden-evolution/data/attention_mass_0p5b.json"></div></div>

<script src="/projects/hidden-evolution/attention-chart.js" defer></script>

<p class="lens-caption">Share of a generated token's attention on system, image and text tokens across layers. Each panel has its own y range, so read the shape of a curve, not its height.</p>

Attention mass measures how much of a generated token's attention falls on
visual tokens at each layer. On general tasks it decreases with depth, so
visual tokens are used mainly in the shallow layers, but on text-centric tasks
it stays high throughout, so utilisation is task-dependent. LW-AT distributes
attention much as IN-CT does, since both let visual and text tokens interact
in the same attention, yet IN-CT still performs better. In LW-GC the visual
contribution is set instead by fixed learned gates that do not adapt to the
input, which is why LW-AT stays ahead of it. Attention allocation alone
therefore does not explain the gap. What differs is the quality of the visual
representation each layer has to work with.

## Filtering the image tokens

Everything so far is observational. To test whether the frequency content
actually matters, we filter the image tokens inside one quarter of the LLM
layers and re-evaluate, which turns the correlation into an intervention.

<div class="lens-wrap"><div data-freq-root data-src="/projects/hidden-evolution/data/freq_filter.json"></div></div>

<script src="/projects/hidden-evolution/freq-filter-chart.js" defer></script>

<p class="lens-caption">Score change when the image tokens are frequency-filtered inside one quarter of the LLM layers, as that window moves from the earliest quarter to the latest. The strip on top marks which layers the window covers.</p>

The damage lands where the frequency curves said it would. Filtering the
middle quarters costs IN-CT heavily on OCR and chart tasks, while the
layer-wise models barely register it. Those middle layers are exactly where
IN-CT's amplitude was climbing, so removing that content there breaks the
tasks that depend on it. The layer-wise models lose little because they never
built it in the first place.

## Hybrid integration

IN-CT and LW-AT capture complementary frequency characteristics, IN-CT
progressively building high-frequency representations while LW-AT maintains
low-frequency ones. To test whether both can be used at once, we combine them
in a hybrid model, interleaving layer-wise attention injection before the
in-context tokens with a one-to-one token mapping. The hybrid outperforms
every other paradigm across most benchmarks, showing that a VLM benefits from
access to both high-frequency and low-frequency visual features.

<div class="lens-wrap"><div data-hybrid-root data-src="/projects/hidden-evolution/data/hybrid_scores.json"></div></div>

<script src="/projects/hidden-evolution/hybrid-chart.js" defer></script>

<p class="lens-caption">The hybrid against each paradigm on its own, across the twenty benchmarks on Qwen-0.5B. The last frame prints the hybrid's gain over IN-CT per benchmark.</p>

## Takeaways

We compared in-context and layer-wise integration under identical training
conditions. Under in-context injection, visual tokens evolve smoothly across
layers, shifting toward high-frequency detail before converging with the
language space, while under layer-wise injection they evolve discontinuously,
stay low-frequency and remain orthogonal to it. The performance gap comes from
the quality of these representations, not from how much attention the image
receives, and combining both paradigms recovers the strengths of each.
 
While our study focuses on the vision-language setting, we believe these
findings are relevant to the broader MLLM community. Different modalities may
inherently benefit from different frequency characteristics, and understanding
which integration paradigm best preserves the frequency properties critical to
each modality could inform the design of more effective multimodal systems.
