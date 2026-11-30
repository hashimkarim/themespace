# AgenticDriver client

The browser client from [AgenticDriver](https://github.com/agenticdriver/agenticdriver) at `f34507e` (branch `image-output`),
bundled so builds need no unpublished package. MIT, see LICENSE.

Rebuild from a checkout of that commit:

```sh
npx esbuild src/client.ts --bundle --format=esm --platform=browser --target=es2022 \
  --minify --outfile=/path/to/themespace/web/vendor/agenticdriver/client.js
```
