# Third-party notices

## CesiumJS

Copyright 2011-2026 CesiumJS Contributors.

CesiumJS is licensed under the Apache License 2.0 and contains additional
third-party code documented in its package license file. The unmodified,
complete file is installed at `node_modules/cesium/LICENSE.md` and copied into
the generated application as `public/cesium/LICENSE.md` by
`scripts/prepare-cesium-assets.mjs`.

- Project: <https://github.com/CesiumGS/cesium>
- License: <https://github.com/CesiumGS/cesium/blob/main/LICENSE.md>

CesiumJS source is consumed as an npm dependency. This project does not patch or
vendor a modified CesiumJS source tree.

## Volumetric cloud atmosphere scattering reference

Copyright (c) 2026 Leonardo Soares Gonçalves.

The rendering architecture was studied as a design reference. No source or
asset from the project is vendored here. The reference project is licensed
under the MIT License.

- Project: <https://github.com/leoawen/volumetric_cloud_atmosphere_scattering>
- License: <https://github.com/leoawen/volumetric_cloud_atmosphere_scattering/blob/main/LICENSE>

The reference license is reproduced below:

> MIT License
>
> Copyright (c) 2026 Leonardo Soares Gonçalves
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## lightest/clouds rendering reference

Copyright © 2021-2025 Nikita Agafonov.

The optical-depth sampling and cloud-shadow implementation were studied as a
design reference. No upstream source file or asset is vendored here.

- Project: <https://github.com/lightest/clouds>
- License: <https://github.com/lightest/clouds/blob/main/LICENSE>

The reference license is reproduced below:

> MIT License
>
> Copyright © 2021-2025 Nikita Agafonov
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
> THE SOFTWARE.

## three-geospatial Beer Shadow Map reference

Copyright (c) 2024 Shota Matsuda.

The front-depth, mean-extinction, and maximum-optical-depth Beer Shadow Map
representation was studied as a design reference. No upstream source file or
asset is vendored here.

- Project: <https://github.com/takram-design-engineering/three-geospatial>
- License: <https://github.com/takram-design-engineering/three-geospatial/blob/main/LICENSE>

The reference license is reproduced below:

> The MIT License (MIT)
>
> Copyright (c) 2024 Shota Matsuda
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## Hosted map data

Map and tileset data loaded at runtime are external services and are not
distributed under this repository's MIT license. Their on-screen credits and
terms must be preserved, including Google Maps Platform, Cesium ion, and
OpenStreetMap/Open Database License attribution where applicable.
