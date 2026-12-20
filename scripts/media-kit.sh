#!/usr/bin/env bash
# Standalone development kit. Nothing in this directory enters a Tauri bundle.
set -euo pipefail
root="${1:?absolute path to a new build directory}"
mkdir -p "$root"
cd "$root"
if [[ ! -d source ]]; then
  git -c core.autocrlf=false clone -q --depth=1 --branch n8.1.4 https://github.com/FFmpeg/FFmpeg.git source
fi
cd source
test "$(git rev-parse HEAD)" = b591b1fc0f69af869a2462963b96ef8aeeb456b6
git diff --quiet HEAD
platform=()
case "$(uname -s)" in
  Darwin) platform=(--enable-videotoolbox --enable-encoder=h264_videotoolbox) ;;
  MINGW*|MSYS*) platform=(--enable-mediafoundation --enable-encoder=h264_mf --extra-ldflags=-static) ;;
esac
./configure "${platform[@]}" --prefix="$root/kit" --disable-gpl --disable-version3 --disable-nonfree \
 --disable-autodetect --disable-network --disable-debug --disable-doc --disable-x86asm \
 --disable-everything --enable-indev=lavfi --disable-ffplay \
 --enable-protocol=file,pipe --enable-demuxer=mov,matroska,avi,mp3,wav,flac,aac,ogg \
 --enable-parser=h264,hevc,mpeg4video,mpegaudio,aac,flac,opus,vp8,vp9,vorbis \
 --enable-decoder=wrapped_avframe,h264,hevc,mpeg4,mjpeg,rawvideo,prores,vp8,vp9,aac,mp3,mp3float,pcm_s16le,pcm_s24le,pcm_f32le,flac,opus,vorbis \
 --enable-encoder=wrapped_avframe,mpeg4,gif,bmp,aac,pcm_s16le,flac \
 --enable-muxer=mp4,mov,avi,matroska,gif,image2,ipod,adts,wav,flac \
 --enable-filter=scale,crop,format,transpose,hflip,vflip,fps,aresample,volume,afade,concat,anull,null,trim,atrim,aformat,asetpts,loudnorm,testsrc2,sine
make -j3
make install-progs
"$root/kit/bin/ffmpeg" -L 2>&1 | grep -i 'lesser general public license'
