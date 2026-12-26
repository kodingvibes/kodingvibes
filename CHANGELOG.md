> Desde la 0.6.0, los cambios de cada versión están en las [releases de GitHub](https://github.com/kodingvibes/kodingvibes/releases).

## [0.5.2](https://github.com/kodingvibes/kodingvibes/compare/v0.5.1...v0.5.2) (2026-09-21)


### Bug Fixes

* **deps:** clear every production advisory, including a critical in next ([c449e74](https://github.com/kodingvibes/kodingvibes/commit/c449e74dbb947db61b55ca6e1003650589091e18))

## [0.5.1](https://github.com/kodingvibes/kodingvibes/compare/v0.5.0...v0.5.1) (2026-09-21)


### Bug Fixes

* **api/bot:** filtrar borradores, contenido eliminado y votos ajenos en los GET ([8fe4de3](https://github.com/kodingvibes/kodingvibes/commit/8fe4de34ff5359fcc8a88afa82429a84cd2b00ec))
* **api/bot:** filtrar borradores, contenido eliminado y votos ajenos en los GET ([faaf2c2](https://github.com/kodingvibes/kodingvibes/commit/faaf2c2a317e8e382a3376661dc149b5afe0b73c))
* **ci:** give semantic-release an admin PAT and a clear failure message ([bf79352](https://github.com/kodingvibes/kodingvibes/commit/bf7935214abf6f79566e6b087a6a237f9ab71c19))
* **ci:** use GH_TOKEN for release to bypass branch protection ([aa80474](https://github.com/kodingvibes/kodingvibes/commit/aa80474e69f899a0a0a2fdc0d38c6b39f0b80ea2))
* **deps:** pin jsdom to 26.1.0 so post pages stop returning 500 ([5afc9eb](https://github.com/kodingvibes/kodingvibes/commit/5afc9eb9d66e725a3708f756c44075d200ced9d0))
* **mock:** make the Supabase stand-in support any query chain ([1c8fa4f](https://github.com/kodingvibes/kodingvibes/commit/1c8fa4fe6eecf9e7723958eda746de0dd39c65a2))
* **ssr:** render pages on the server so clients without JS get content ([8cde08d](https://github.com/kodingvibes/kodingvibes/commit/8cde08de46746601b71992232b94cf2d0f2749e6))
* **styles:** stop emitting :is() so old engines keep dark mode ([b480a95](https://github.com/kodingvibes/kodingvibes/commit/b480a954678b799466cf994829111a8f11adcd52))
* **submit:** reparar el build tipando el payload del insert de posts ([dea6599](https://github.com/kodingvibes/kodingvibes/commit/dea6599e7f99c6a4d2fc579908a5a8f8f05c689f))


### Performance Improvements

* **feed:** cache the public queries behind the server render ([a198b81](https://github.com/kodingvibes/kodingvibes/commit/a198b81c858274747d0cdda0212e01734c927367))

# [0.5.0](https://github.com/kodingvibes/kodingvibes/compare/v0.4.0...v0.5.0) (2026-07-26)


### Bug Fixes

* add clipboard fallback for share button and pre-generate OG image on post creation ([9bcf5da](https://github.com/kodingvibes/kodingvibes/commit/9bcf5da8791c6c7170cf84965598029198bc0514))
* add username to git remote URL for PAT auth ([bf73792](https://github.com/kodingvibes/kodingvibes/commit/bf73792a47fd11f99418a3322d8c58084d3b48b6))
* cast post.status to correct type in PostActionsClient ([1e6dc6b](https://github.com/kodingvibes/kodingvibes/commit/1e6dc6b8bb850a8a826bb3201068f8a324ed04e2))
* **comments:** drop deleted_at from update payload; ensure column exists ([c309ee3](https://github.com/kodingvibes/kodingvibes/commit/c309ee3358db2366e772c38d03229742e9a9fbb2))
* **comments:** revert fetchComments to select('*') ([26a5b32](https://github.com/kodingvibes/kodingvibes/commit/26a5b32874e697dd85c98a0be921e85aa3e43b34))
* correct Spanish setUsernameHint translation ([4358ad7](https://github.com/kodingvibes/kodingvibes/commit/4358ad73afb97bc6ccd3ca4991652cc10ed9b882))
* **csp,analytics:** remove vercel analytics and add worker-src ([0ffb767](https://github.com/kodingvibes/kodingvibes/commit/0ffb767b86d6474b976143e6667603ccf4d8f020)), closes [#419](https://github.com/kodingvibes/kodingvibes/issues/419)
* **csp:** allow youtube iframes and thumbnails ([1f02ee2](https://github.com/kodingvibes/kodingvibes/commit/1f02ee26d42add9624b0ba550727d275176b3d9f))
* **db:** ensure is_deleted column exists on comments ([79eb6c8](https://github.com/kodingvibes/kodingvibes/commit/79eb6c8adba454bb6925cc8b70154b6401be24a2))
* ensure Plus Jakarta Sans font loads correctly with !important ([568b4b7](https://github.com/kodingvibes/kodingvibes/commit/568b4b7edf3e12497ff6b8757a41aa2b335a4646))
* eslint errors - use Link instead of a, type user_metadata ([892ae79](https://github.com/kodingvibes/kodingvibes/commit/892ae799edd1920a41c4ae798a5a682b712d6fc3))
* exclude all API routes from locale middleware ([67b3b28](https://github.com/kodingvibes/kodingvibes/commit/67b3b287f0367e123c0937b189c842a643707133))
* **groups:** count only published posts in post_count ([af37572](https://github.com/kodingvibes/kodingvibes/commit/af375725207ad3c13c94f1ead4457fb10b052ac7))
* harden auth callback URL handling and API key lifecycle ([5d962d9](https://github.com/kodingvibes/kodingvibes/commit/5d962d99fb231497374034179eadc3ebdf4ea34a))
* harden bot API key validation and config checks ([fb39caa](https://github.com/kodingvibes/kodingvibes/commit/fb39caacf9a04fc1873a81da1f47ca34c4bcefce))
* **i18n:** restore missing profile hint keys in Spanish ([4ba83ed](https://github.com/kodingvibes/kodingvibes/commit/4ba83ede8115556a1f7a46706d0c1f05c8686a2d))
* **images:** disable next/image optimization (Vercel 402) ([150a2ec](https://github.com/kodingvibes/kodingvibes/commit/150a2eccbae122834dc0895962d2a63ba441bdfe))
* **images:** supabase remote pattern, paste in edit, X button z-index ([4d59f04](https://github.com/kodingvibes/kodingvibes/commit/4d59f0434f4e7dbb7f2219346031e79fb23d97a9))
* improve OG image error handling and base64 conversion ([f6a99a7](https://github.com/kodingvibes/kodingvibes/commit/f6a99a7170c0e016713be21c8382a79ffc1e623a))
* inline PAT directly in git push URL ([2c1c4e3](https://github.com/kodingvibes/kodingvibes/commit/2c1c4e34b3583b751efdd23783336e9ccc495890))
* **notify-email:** add egress IP diagnostic for Brevo IP whitelist ([869d209](https://github.com/kodingvibes/kodingvibes/commit/869d209bf93b52b8a95ac98b611e962ef5fd07fb))
* **notify-email:** use kodingvibes.com as default SITE_URL ([e9317dd](https://github.com/kodingvibes/kodingvibes/commit/e9317dde5e8c8f7d9178fa47ecd7c1aa13a18b48))
* pass PAT to checkout step so git push uses it automatically ([796792e](https://github.com/kodingvibes/kodingvibes/commit/796792e65eed71183f6690ad9e2037dae070740e))
* pass post image URL to OG generator for social previews ([03e8051](https://github.com/kodingvibes/kodingvibes/commit/03e80512b52f2c061b76fac35f3a25c6a5840c70))
* pipe base64 content via stdin to avoid argument length limit ([f4540da](https://github.com/kodingvibes/kodingvibes/commit/f4540da46aabbe7e5e17bc80bd2dbfa237db7a4c))
* **post:** halo blur scoped to the image area only ([3858555](https://github.com/kodingvibes/kodingvibes/commit/3858555bef5130295be75cbd08233eece981aa95))
* **post:** hide cover image when youtube video is present ([bb89ebf](https://github.com/kodingvibes/kodingvibes/commit/bb89ebf28899451ecb2d7342bbaae85ccc44ce5d))
* **posts:** fallback when video_url column is missing ([ae0602a](https://github.com/kodingvibes/kodingvibes/commit/ae0602ad7e7ea8c464af3243b096e1958b0d6be3))
* preserve channel query and restrict submit channels ([795bd24](https://github.com/kodingvibes/kodingvibes/commit/795bd24c6dea4a0109946b6f7729080f1f5417b6))
* prevent prerender crash in sitemap and layout ([7bc432c](https://github.com/kodingvibes/kodingvibes/commit/7bc432ce3fd0bd8c809d0129d5d6d76d23e3f1f5))
* **profile:** keep public profile banner behind header content ([a710b4e](https://github.com/kodingvibes/kodingvibes/commit/a710b4ebc8603514a8114d79d30212ed77384450))
* recover missing profile before creating API keys ([622823c](https://github.com/kodingvibes/kodingvibes/commit/622823c0a03efb205dec6985d2f8053de06bf55d))
* regenerate package-lock.json to resolve npm ci sync issue ([a97e548](https://github.com/kodingvibes/kodingvibes/commit/a97e548b961685effd48dc8c255873f4ecefe63f))
* remove edit time limit for draft posts ([d7e8aaf](https://github.com/kodingvibes/kodingvibes/commit/d7e8aafd29312c6612744e131195a4a51bdb6d4c))
* rename GH_TOKEN to PAT_TOKEN to avoid conflict with built-in env ([ea2ff17](https://github.com/kodingvibes/kodingvibes/commit/ea2ff1732aac9fedbd261d34773da61b664b58b2))
* rename IRC to Chat, fix eslint ([4450356](https://github.com/kodingvibes/kodingvibes/commit/44503564e8f2a626c613f607a3fe97588b34cacd))
* require bot API key via request headers ([c1bb2c4](https://github.com/kodingvibes/kodingvibes/commit/c1bb2c45967e058f50cb5425ae5f3991a13fb01a))
* restore userRole state and disable unused var lint rule ([71c4964](https://github.com/kodingvibes/kodingvibes/commit/71c4964cab786925bd894c783f2b471b35f7823e))
* return OG images as binary response with content length ([0d5f4bc](https://github.com/kodingvibes/kodingvibes/commit/0d5f4bc4fc783a4fd7d5df3bad76fa77727b82dd))
* show header auth requirement in bot docs panel ([0916c49](https://github.com/kodingvibes/kodingvibes/commit/0916c49b2d7c857b29fd3270aff7827f3011e752))
* show loading state when channel filter changes ([afc70bf](https://github.com/kodingvibes/kodingvibes/commit/afc70bf832f04c8343e47a0ef28c5b9de0161b7e))
* show production base URL in bot API header ([18ab49a](https://github.com/kodingvibes/kodingvibes/commit/18ab49a8f54c389243ee707251ee8f2687d11d06))
* **sitemap:** add force-dynamic to prevent static rendering error ([f77ca8e](https://github.com/kodingvibes/kodingvibes/commit/f77ca8eeae2661769964d071fd3519ee32239866))
* skip rate limiting for API routes before locale middleware ([781518b](https://github.com/kodingvibes/kodingvibes/commit/781518b3e0fa64ebc7fffa7585b92a9230a54abd))
* **sso:** redirect to ?auth_required=1&next=... when user is anonymous ([63f1eb8](https://github.com/kodingvibes/kodingvibes/commit/63f1eb80352618b36205e9e92168545376a28443))
* **sso:** sign IRC bridge token with the current audience ([7aee274](https://github.com/kodingvibes/kodingvibes/commit/7aee2746566d5e343ad4b5746185a2f013dca7e7))
* **storage:** create images bucket migration and surface upload errors ([d215113](https://github.com/kodingvibes/kodingvibes/commit/d215113934d50ab452138900bc041fa18a044de8))
* **typography:** load Plus Jakarta Sans via next/font globally ([0fd4f46](https://github.com/kodingvibes/kodingvibes/commit/0fd4f465ac93339f7cca8f312f4847cd95b56072))
* use absolute URL for OG image in social meta tags ([fde8951](https://github.com/kodingvibes/kodingvibes/commit/fde8951234bee150f731b75e608c7aff6bccb9a3))
* use gh api to push lockfile instead of git push ([91f226b](https://github.com/kodingvibes/kodingvibes/commit/91f226b428c2ad431576c48caf6f0bfb412283b0))
* use nodejs runtime for OG image generation ([39f7f3b](https://github.com/kodingvibes/kodingvibes/commit/39f7f3b3c14bff386b4d7515ac346a196b838eb5))
* use PAT for lockfile healer push authentication ([3c34b2f](https://github.com/kodingvibes/kodingvibes/commit/3c34b2f56aa17cbbd1461d6fa9c6cc2f9ab496ad))
* use python3 to build payload and write to temp file ([44c66f2](https://github.com/kodingvibes/kodingvibes/commit/44c66f2092f6e8aa4ee71a6a90ab015d47485a1c))
* **youtube:** normalize urls and parse embed ids reliably ([514769c](https://github.com/kodingvibes/kodingvibes/commit/514769ca8f65ad4c49b62a5dd01536326598ab07))
* **youtube:** recover embed from thumbnail-only posts ([eff5524](https://github.com/kodingvibes/kodingvibes/commit/eff5524a6a27db54453dd85be5a7400c76e3f105))


### Features

* add bot api key workspace and management endpoints ([2ccae32](https://github.com/kodingvibes/kodingvibes/commit/2ccae32833544a560697dbf3411865ac19b83a73))
* add bot api reference panel in profile ([c412347](https://github.com/kodingvibes/kodingvibes/commit/c412347deea7ed9ae471c219667e4d42eea06dcf))
* add drafts access in mobile side menu ([7e46728](https://github.com/kodingvibes/kodingvibes/commit/7e467284c3ab0bfe72789827fa3573c27009dd3a))
* add one-click copy for bot API docs ([07401f5](https://github.com/kodingvibes/kodingvibes/commit/07401f5db3679f78d6f99818a1d59d188e2f1b2f))
* add paginated bot reads and bot author identity ([38a6484](https://github.com/kodingvibes/kodingvibes/commit/38a648407508789ce399e4166698be18d3951211))
* add SSO bridge endpoint to late.sh IRC ([9262ff8](https://github.com/kodingvibes/kodingvibes/commit/9262ff8423c8dc37966a44d7c1a7022bb83de5d8))
* add YouTube video support with thumbnail extraction and improved markdown editor ([65aced7](https://github.com/kodingvibes/kodingvibes/commit/65aced7e21a45910dab34ad60a8eaf2b6bfb4c8e))
* **auth:** clear late.kodingvibes.com IRC session on logout ([dd9c2d3](https://github.com/kodingvibes/kodingvibes/commit/dd9c2d38e7efc9cc19838eb1742d19dc3f617961))
* **auth:** pass late_redirect from localStorage as ?next= in OAuth flow ([efbff81](https://github.com/kodingvibes/kodingvibes/commit/efbff81e9f30a9e7b3be95efbc90ff2975163f6a))
* **auth:** show auth-required modal when ?auth_required=1, read next from URL ([e5a9775](https://github.com/kodingvibes/kodingvibes/commit/e5a97751f621e1d8e5a6fd32380990ad6cbec7ec))
* **card-game:** auto-pass turns when players have no cards ([558fbbb](https://github.com/kodingvibes/kodingvibes/commit/558fbbbb5fbb7984963c6ec3ff538e1837d59728))
* **chat:** webhook inbound for late.sh chat mentions ([57e1620](https://github.com/kodingvibes/kodingvibes/commit/57e162031498c08378f7e6230ab9c409bb26821b))
* collapse bot api docs into accordions ([ec8b4f2](https://github.com/kodingvibes/kodingvibes/commit/ec8b4f2ae36f56501d5d4144db867f641b0831be))
* **comments:** allow admins and authors to delete comments ([6fb5cfc](https://github.com/kodingvibes/kodingvibes/commit/6fb5cfc1ea976e05167a7ec34bf0042cba0cb6d1))
* **hero:** limit popular posts to last month ([b2c44b5](https://github.com/kodingvibes/kodingvibes/commit/b2c44b5af95797b6070f4a23009c06aa30f49738))
* **home:** preview post paragraphs and reorder comments ([f05eaa8](https://github.com/kodingvibes/kodingvibes/commit/f05eaa81e82b8189a1929d8ba26b899ece6b8e00))
* **home:** prompt users to set KodingVibes as homepage ([a4bc6e4](https://github.com/kodingvibes/kodingvibes/commit/a4bc6e49a814b9c35d46994eb5e3c3266093d60f))
* **home:** render post preview as markdown ([8d31117](https://github.com/kodingvibes/kodingvibes/commit/8d31117a513e3c2159b4c81bf26780ab7a31ec00))
* **images:** raise upload limits and add group admin validation ([f574ee2](https://github.com/kodingvibes/kodingvibes/commit/f574ee21761c6410108556a5b24f708f2181d0ac))
* **netrun:** route card-game traffic to standalone app ([80877c9](https://github.com/kodingvibes/kodingvibes/commit/80877c944850d97e6cc70f6c211c4d09191303d4))
* **notifications:** email on new comment/reply via Resend + edge fn ([68daa5e](https://github.com/kodingvibes/kodingvibes/commit/68daa5e95f1db3a198f6655f46cdbbc4aa4384a2))
* **notify-email:** add pg_net trigger as webhook fallback ([5b4381d](https://github.com/kodingvibes/kodingvibes/commit/5b4381d84a46956d9bd7885ea0767a174351441a))
* **notify-email:** switch from Mailgun to Brevo ([68e2d30](https://github.com/kodingvibes/kodingvibes/commit/68e2d30321be2864d2f99d1ecc2c9bb0c3bf19e1))
* **notify-email:** switch from Resend to Mailgun ([e7630d8](https://github.com/kodingvibes/kodingvibes/commit/e7630d89acf87319c4f1df61d66e936cb60c25e4))
* **post:** blurred image background with gradient ([88ab343](https://github.com/kodingvibes/kodingvibes/commit/88ab343427575d28f06d758b9d7043ff7b43f7dc))
* **profile:** add public user pages and banner support ([71dddf1](https://github.com/kodingvibes/kodingvibes/commit/71dddf18519300c7344488a13dfa3af6a7befd57))
* **profile:** email notifications opt-out toggle ([240a264](https://github.com/kodingvibes/kodingvibes/commit/240a26475b591bf2a37cc701272d64d5c0ad7b85))
* **profile:** support avatar upload and rendering ([2628308](https://github.com/kodingvibes/kodingvibes/commit/2628308a0ba1d818ef7470157e5db1cccf2559b0))
* **sso:** forward user_metadata.avatar_url in IRC token ([bc2a7a4](https://github.com/kodingvibes/kodingvibes/commit/bc2a7a44b419c0f55be67c56137335444dbbf27d))
* use post image as OG background with dark overlay ([33f9f26](https://github.com/kodingvibes/kodingvibes/commit/33f9f2682e3e635bc32fec74ec70eb1034f68c37))


### Performance Improvements

* **feed:** reduce per-post queries and centralize role checks ([01fe711](https://github.com/kodingvibes/kodingvibes/commit/01fe7114dcc53e37313e0ca332d12f8f8c59b0b3))
