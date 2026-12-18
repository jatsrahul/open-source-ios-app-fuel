# @oss/ai (placeholder)

Stand-in for the shared Open Source App Store AI plugin (`OssAI`, see AI_CONTRACT.md §3). It is
JavaScript only and reports that no AI engine is available, so Fuel shows "Get AI Engine" and its
offline quick commands. The real Capacitor plugin (Apple Intelligence / llama.cpp, Apple Vision
OCR) replaces this whole folder; `oss/build-ipa.sh` runs its `scripts/fetch-llama.sh` before
`cap sync` when that file exists.
