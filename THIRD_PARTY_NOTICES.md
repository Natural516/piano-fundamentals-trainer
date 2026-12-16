# Third-party notices

This application includes the following local, offline-capable dependencies.

## Score Practice

- [OpenSheetMusicDisplay 1.9.7](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) (BSD-3-Clause) renders MusicXML with VexFlow 1.2.93 (MIT). Its dependencies also include JSZip 3.10.1 (MIT option), loglevel (MIT), typescript-collections (MIT), and VexFlow type declarations (MIT). Optional `gl` tooling serves Node environments.
- [Saxes 6.0.0](https://github.com/lddubeau/saxes) (ISC) parses XML with xmlchars 2.2.0 (MIT).
- [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm provides 90 bundled stereo piano recordings, selected from three velocity layers and encoded as Ogg Opus under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [piano attribution and modifications](docs/score-soundbank.md).

### OpenSheetMusicDisplay license

Copyright 2019 PhonicScore

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## VexFlow 5.0.0

- Package: `vexflow`
- Project: https://github.com/0xfe/vexflow
- License: MIT
- Usage: SVG music-notation layout and rendering.

Copyright (c) 2023-present VexFlow contributors (see AUTHORS.md).
Copyright (c) 2010-2022 Mohit Muthanna Cheppudira.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the conditions in the upstream MIT license.

## Bravura 1.0.2

- Package: `@vexflow-fonts/bravura`
- Project: https://github.com/vexflow/vexflow-fonts
- Font format used: local `bravura.woff2`
- License: SIL Open Font License 1.1 (OFL-1.1)
- Usage: SMuFL music symbols rendered by VexFlow.

Copyright © 2019, Steinberg Media Technologies GmbH (http://www.steinberg.net/), with Reserved Font Name "Bravura".

The Bravura font is used and redistributed under the SIL Open Font License, Version 1.1. Complete license texts are included in `prototype/android-tablet-v1/public/third-party-licenses/`, which Vite copies into the packaged Android Web output.
