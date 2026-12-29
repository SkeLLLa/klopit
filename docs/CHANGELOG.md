## [1.28.0](https://github.com/SkeLLLa/klopit/compare/v1.27.1...v1.28.0) (2026-12-29)

### 🚀 Features

* add a guide to deducting prior-year losses ([57df4c0](https://github.com/SkeLLLa/klopit/commit/57df4c022e5d12c7d9501d41c216986baf6beb6c))
* add a guide to dividend tax credit limits by country ([68980d7](https://github.com/SkeLLLa/klopit/commit/68980d709da0013bf139f9b0a5af0a695f9b4a1b))
* add DB v18 calculation options and time-zone-safe backups ([c25dd98](https://github.com/SkeLLLa/klopit/commit/c25dd98611272060a12b144cf52fc7893ea9fb7f))
* add dividend credit cap, one-off loss deduction and sale-tax screening ([1aa7166](https://github.com/SkeLLLa/klopit/commit/1aa71668ac8cb486aeaefa8e0feffd1440b3b5dc))
* add GLEIF issuer lookup client ([719b2be](https://github.com/SkeLLLa/klopit/commit/719b2bed24b6dfab8f4a864db0bebe6f13beafbd))
* add Polish and Ukrainian share images ([d3ae1e2](https://github.com/SkeLLLa/klopit/commit/d3ae1e27587d95678f9105d3daf79a173f0d3825))
* add settlement dates, merger treatment, loss methods and other costs to data entry ([c538991](https://github.com/SkeLLLa/klopit/commit/c5389910fe2722b2a757a680cdee3bf7640dbb4d))
* add settlement-date gains, merger treatments and borrow fees ([ebb8fef](https://github.com/SkeLLLa/klopit/commit/ebb8fef777f7638dc22461fa19b0cd819966bc48))
* align page head, structured data and breadcrumbs with canonical URLs ([b3f6c3e](https://github.com/SkeLLLa/klopit/commit/b3f6c3e53520535c6334874e01d3344f33bfb2a2))
* apply calculation options and store only results of current inputs ([2f64282](https://github.com/SkeLLLa/klopit/commit/2f64282c6d6234339a04629598405365173df4e6))
* link the new tax guides from navigation, docs and FAQ ([098df44](https://github.com/SkeLLLa/klopit/commit/098df44ff9143f49c5d82e9ba991fc1dac1e9f82))
* look up the issuer country of an ADR at GLEIF on request ([08673e2](https://github.com/SkeLLLa/klopit/commit/08673e279b250bedb3822836ed1ad08f2cdcae1c))
* refuse to convert Russian roubles ([f1903fc](https://github.com/SkeLLLa/klopit/commit/f1903fc2833f8c87e50ba2328044b4dbbb2c6b55))
* show calculation options, notices and form editions in settings, tax form and dashboard ([2723fb7](https://github.com/SkeLLLa/klopit/commit/2723fb791d32473b0196b41f1c7e5ec43327938a))
* tell users when weekly NBP table B rates are used ([5fdf0ff](https://github.com/SkeLLLa/klopit/commit/5fdf0ff523ce4d83a6782b76ad2254d011465691))
* use NBP table B for currencies outside table A ([2f1c510](https://github.com/SkeLLLa/klopit/commit/2f1c510a4ee748da884f739d2980271f63e3fd0c))

### 🛠 Fixes

* apply the earlier treaty rates of Georgia and Malaysia before 2024 ([325bc64](https://github.com/SkeLLLa/klopit/commit/325bc6404f300251f8e4ff894d858f8b57721618))
* ask NBP table B once for a currency that left table A ([e3bbbc4](https://github.com/SkeLLLa/klopit/commit/e3bbbc457c679bee7a9ee96248b55edc10f4d10a))
* close loose ends of the tax rules review ([4878710](https://github.com/SkeLLLa/klopit/commit/4878710721bfe1c722a48f1fd88c64179e1a0c0c))
* close year-end gaps between sessions and other review findings ([6a8c7f7](https://github.com/SkeLLLa/klopit/commit/6a8c7f710271ea91dd28d1955d5b0e88e2f488a2))
* correct dividend treaty rates and add legal source registry ([ef5365d](https://github.com/SkeLLLa/klopit/commit/ef5365da8b5ba4ebfdbcd2a06d90113d8465c047))
* correct settlement date advice, rate wording and docs links ([77ed449](https://github.com/SkeLLLa/klopit/commit/77ed449ae1d80f7fb29cacec961fb2e76a8e6388))
* harden backup validation and close old tabs on upgrade ([9d0e82f](https://github.com/SkeLLLa/klopit/commit/9d0e82ffbd00499a6861a5aa41159764a56d91ab))
* hide the issuer check when withholding rows name several countries ([134692e](https://github.com/SkeLLLa/klopit/commit/134692e74613f41a5d480bc0067be8904f8501bb))
* keep guide sources inside the screen on phones ([957d3eb](https://github.com/SkeLLLa/klopit/commit/957d3eb13c433097d4fa1031ff9bb5e7c919819a))
* keep headings and answers in Markdown mirrors ([9eb2537](https://github.com/SkeLLLa/klopit/commit/9eb25371ecf55540f65da92660b1e69c16cfb5f0))
* keep table rows and word spaces intact in Markdown mirrors ([c358150](https://github.com/SkeLLLa/klopit/commit/c358150f74bc5bd36d385e431f90e53a647e6429))
* link internal pages with a trailing slash ([fed68b0](https://github.com/SkeLLLa/klopit/commit/fed68b02f861754f8b4104797026e0065f54c054))
* match differing year-end rows and close last review findings ([0a03eea](https://github.com/SkeLLLa/klopit/commit/0a03eead57d12e3f70d75f599961542971cce834))
* match structured data to visible text in three guides ([deffa89](https://github.com/SkeLLLa/klopit/commit/deffa89c93fc1806b023eb17a399f5f9969b662e))
* refuse duplicate imports and report every row left out ([8cddaa1](https://github.com/SkeLLLa/klopit/commit/8cddaa118d01de796979706b1f62bdc60b416915))
* reject a GLEIF jurisdiction that is not an ISO 3166 code ([2cb82c3](https://github.com/SkeLLLa/klopit/commit/2cb82c33bd30bd58a72145b4c1c7272553a92fb5))
* report an issuer country accepted twice as saved once ([5b6ecc5](https://github.com/SkeLLLa/klopit/commit/5b6ecc517f793ce5ac3f40bb1e07af933081cd50))
* restore backups from the settings page ([b3fd2f4](https://github.com/SkeLLLa/klopit/commit/b3fd2f4571fafe0d52943a39157ecc455f523607))
* say on the home page which data stays on the device ([8f43c80](https://github.com/SkeLLLa/klopit/commit/8f43c808f7f0997015196f4a9af54a6eb3a27a53))
* show the PIT-38 year that is due next ([1bf2f49](https://github.com/SkeLLLa/klopit/commit/1bf2f496562177970c5b77c42f16483a79594147))
* show the text of the last line in the docs menu ([ae2ffd9](https://github.com/SkeLLLa/klopit/commit/ae2ffd97ecb93ce2a49554e94aba255d0ba1adce))
* use the NBP name in the Ukrainian share image ([69f662c](https://github.com/SkeLLLa/klopit/commit/69f662c07b7b107f98b5e912f8e5820c81999ffa))

### 📔 Docs

* add a guide to FIFO across accounts and share transfers ([adc8238](https://github.com/SkeLLLa/klopit/commit/adc82389d28db5bd433cca73d2c6caa74579370a))
* add a guide to RSU and ESPP cost in PIT-38 ([c1d03a3](https://github.com/SkeLLLa/klopit/commit/c1d03a3953fe7d87c2ea892824869fe870279605))
* answer first in guides and FAQ, correct ESPP cost and form scope ([4af0ca2](https://github.com/SkeLLLa/klopit/commit/4af0ca2aab144ee5237d493793f5cfff677b92c6))
* correct tax rules and defaults in the AI files ([42c5e8d](https://github.com/SkeLLLa/klopit/commit/42c5e8d60acd4ce77a9904b25da158daa15d9e7c))
* correct tax texts, sources and wording after the legal review ([93433ef](https://github.com/SkeLLLa/klopit/commit/93433ef38f1d84a62b93d7de04fd0a9a8e0959b8))
* describe calculation options, mergers, losses and notices ([08a4e49](https://github.com/SkeLLLa/klopit/commit/08a4e492c5ac0cf18074bd7b9cd2f32354215ee4))
* name every condition for the issuer check ([1300c1d](https://github.com/SkeLLLa/klopit/commit/1300c1ddb8cfea1397aa6953a14b6eeb63c1635f))
* replace the dead inlang badge with a Fink link badge ([d18d40e](https://github.com/SkeLLLa/klopit/commit/d18d40e89e435685f9afb940be085bdcb599e074))
* rewrite tax guides for settlement dates, credit limits and corporate events ([d3701ba](https://github.com/SkeLLLa/klopit/commit/d3701ba0091e2023923d14ae27f4dbed83ccd8e0))
* say what the NBP and GLEIF requests send ([0affb46](https://github.com/SkeLLLa/klopit/commit/0affb46fb762360da7c7ab3a617c5c4591447fdd))

### 🧾 Other

* recompile translations after the build in mise check ([889107d](https://github.com/SkeLLLa/klopit/commit/889107da737560f48f09bb6af2173f2db57c8064))

## [1.27.1](https://github.com/SkeLLLa/klopit/compare/v1.27.0...v1.27.1) (2026-12-29)

### 🛠 Fixes

* **deps:** consolidate dependabot updates ([877addf](https://github.com/SkeLLLa/klopit/commit/877addfe6fbe6b82b8f41a3972f02e610e609fd6))
* **deps:** drop local registry urls from lockfile ([08064f6](https://github.com/SkeLLLa/klopit/commit/08064f6393d043a7468aefc8df037da95b39a495))

## [1.27.0](https://github.com/SkeLLLa/klopit/compare/v1.26.3...v1.27.0) (2026-12-29)

### 🛠 Fixes

* handle IBKR position flips and shorts open during a merger ([9cb1366](https://github.com/SkeLLLa/klopit/commit/9cb13660c48b354c55678939cc8422f4925f2b14))

### 🚀 Features

* support IBKR short sales and import borrow fees ([e8c4db4](https://github.com/SkeLLLa/klopit/commit/e8c4db4677db182087c3eb084c832aa54a0ef7c6))

### 🧾 Other

* **deps-dev:** bump the all-minor-patch group with 5 updates ([d0ffad3](https://github.com/SkeLLLa/klopit/commit/d0ffad304c928221e92aeaa413f1624a6cfd5a38))

## [1.26.3](https://github.com/SkeLLLa/klopit/compare/v1.26.2...v1.26.3) (2026-12-14)

### 🛠 Fixes

* **deps:** bump the all-minor-patch group across 1 directory with 22 updates ([4966050](https://github.com/SkeLLLa/klopit/commit/496605080a665db8840e51a9bcbaad5a7945393a))

## [1.26.2](https://github.com/SkeLLLa/klopit/compare/v1.26.1...v1.26.2) (2026-11-01)

### 🛠 Fixes

* **deps:** bump the all-minor-patch group with 7 updates ([bd78f3f](https://github.com/SkeLLLa/klopit/commit/bd78f3fef99490fc58060f604be7af42e5f03ec0))

## [1.26.1](https://github.com/SkeLLLa/klopit/compare/v1.26.0...v1.26.1) (2026-10-26)

### 🛠 Fixes

* **deps:** bump the all-minor-patch group across 1 directory with 8 updates ([f7420d6](https://github.com/SkeLLLa/klopit/commit/f7420d64316506f727e1251b21c9878d296826dc))

### 🧾 Other

* **deps-dev:** bump @oxc-node/core from 0.1.7 to 1.0.0 ([b498911](https://github.com/SkeLLLa/klopit/commit/b498911ba787274c27ea9002f638063aba66b493))

## [1.26.0](https://github.com/SkeLLLa/klopit/compare/v1.25.2...v1.26.0) (2026-10-19)

### 🛠 Fixes

* **release:** pin conventionalcommits preset to v9 ([7fe8693](https://github.com/SkeLLLa/klopit/commit/7fe86938d133fb74240bd57be7ffd9e497fd18f7))

### 🧾 Other

* **deps-dev:** bump @types/node from 25.9.2 to 26.0.1 ([c93f464](https://github.com/SkeLLLa/klopit/commit/c93f4644b25a057eefae5222835c118ffd743b65))
* **deps-dev:** bump conventional-changelog-conventionalcommits ([660fefd](https://github.com/SkeLLLa/klopit/commit/660fefd6df4d82211e5177f049ab092ab522c03c))
* **deps:** bump actions/cache from 5 to 6 in the all-actions group ([9f1f54f](https://github.com/SkeLLLa/klopit/commit/9f1f54f2a7e57c8eae3a57cb95dc04d0d1926165))
* **deps:** bump actions/setup-node in the all-actions group ([ae5bc3a](https://github.com/SkeLLLa/klopit/commit/ae5bc3a00dc87e211ed68bcd3c2b3873da4ac314))
* **deps:** bump ts to 7 ([0f948b8](https://github.com/SkeLLLa/klopit/commit/0f948b832b85377cfe3dae72353cbb63c025e524))

### 🚀 Features

* upgrade and fixes ([#58](https://github.com/SkeLLLa/klopit/issues/58)) ([4dfb3ff](https://github.com/SkeLLLa/klopit/commit/4dfb3ff6817b69aa7a3ef2cbd0116bb8ec2ec43f)), closes [#lib](https://github.com/SkeLLLa/klopit/issues/lib) [#lib](https://github.com/SkeLLLa/klopit/issues/lib) [#lib](https://github.com/SkeLLLa/klopit/issues/lib)

## [1.25.2](https://github.com/SkeLLLa/klopit/compare/v1.25.1...v1.25.2) (2026-06-22)

### 🧾 Other

* **deps:** bump actions/checkout from 6 to 7 in the all-actions group ([0f5a4ab](https://github.com/SkeLLLa/klopit/commit/0f5a4ab1bbdf5bcf44c4bfd608f064ce03c36f71))
* **deps:** bump codecov/codecov-action in the all-actions group ([6828373](https://github.com/SkeLLLa/klopit/commit/6828373457d7ecabd6d64ad682d4f330d64a9174))

### 🛠 Fixes

* **deps:** bump the all-minor-patch group across 1 directory with 11 updates ([1ac15ad](https://github.com/SkeLLLa/klopit/commit/1ac15ade4cf109b496283125d6fc6983ef23db99))
* **deps:** bump the all-minor-patch group with 9 updates ([f7e5cc4](https://github.com/SkeLLLa/klopit/commit/f7e5cc4ce9261f648d5434df94e8457fa7559762))

## [1.25.1](https://github.com/SkeLLLa/klopit/compare/v1.25.0...v1.25.1) (2026-06-01)

### 🛠 Fixes

* **deps:** bump the all-minor-patch group with 8 updates ([9838f8a](https://github.com/SkeLLLa/klopit/commit/9838f8adaf4e55321f0df93736d148eb2a94845e))

## [1.25.0](https://github.com/SkeLLLa/klopit/compare/v1.24.5...v1.25.0) (2026-05-27)

### 🚀 Features

* add settlement-date trade NBP option ([f484cdd](https://github.com/SkeLLLa/klopit/commit/f484cdd53d49fb92999b86b00570a8d918e3463c))

## [1.24.5](https://github.com/SkeLLLa/klopit/compare/v1.24.4...v1.24.5) (2026-05-26)

### 🛠 Fixes

* **deps:** bump the all-minor-patch group with 8 updates ([21a2c40](https://github.com/SkeLLLa/klopit/commit/21a2c40275498aa13f5c7b1fae392965c3d56a28))

### 🧾 Other

* relax body-max-line-length rule in commitlint config ([d0c1424](https://github.com/SkeLLLa/klopit/commit/d0c1424bc9200f52a7a1fb83be02766f95a4021b))
* **deps-dev:** bump @commitlint/config-conventional ([7868e01](https://github.com/SkeLLLa/klopit/commit/7868e013aef1289a6f7b55bfb5207812bc9a832b))
* **deps-dev:** bump @commitlint/config-conventional ([a13533f](https://github.com/SkeLLLa/klopit/commit/a13533fe34b9456b0a51840d3ac75803cec2595d))
* **deps-dev:** bump the all-minor-patch group with 6 updates ([03be20a](https://github.com/SkeLLLa/klopit/commit/03be20afc6a7188ae24fb4f11ba1d297d9d1e234))
* **deps:** bump the all-actions group with 2 updates ([d61d088](https://github.com/SkeLLLa/klopit/commit/d61d08847b9fa7deac3f4105c738e6e3b76457b3))

## [1.24.4](https://github.com/SkeLLLa/klopit/compare/v1.24.3...v1.24.4) (2026-05-17)

### 🛠 Fixes

* **deps:** bump devalue from 5.8.0 to 5.8.1 ([572cc5a](https://github.com/SkeLLLa/klopit/commit/572cc5ae54916a1c9ff82aa7a457d3a416498925))

## [1.24.3](https://github.com/SkeLLLa/klopit/compare/v1.24.2...v1.24.3) (2026-05-16)

### 🛠 Fixes

* **deps:** bump svelte from 5.55.5 to 5.55.7 ([9dcf7ef](https://github.com/SkeLLLa/klopit/commit/9dcf7efffc069aa88f80116d30f861139abd1271))

### 🧾 Other

* add commitlint config with relaxed body-max-line-length ([9747a3b](https://github.com/SkeLLLa/klopit/commit/9747a3b611f4ecbeada420a74184fc350de04c6c))
* **deps-dev:** bump the all-minor-patch group with 10 updates ([d203c14](https://github.com/SkeLLLa/klopit/commit/d203c14d83cfa30012e5ef15298aa0e3a8b13149))

## [1.24.2](https://github.com/SkeLLLa/klopit/compare/v1.24.1...v1.24.2) (2026-05-05)

### 🛠 Fixes

* **deps:** bump @unovis/svelte from 1.6.4 to 1.6.5 ([542cf73](https://github.com/SkeLLLa/klopit/commit/542cf73d3a288caeca969e59a465ffdae02862cc))

### 🧾 Other

* **deps-dev:** bump the all-minor-patch group across 1 directory with 6 updates ([367b3c3](https://github.com/SkeLLLa/klopit/commit/367b3c31496dc45b25f240bde148935067d3e126))

## [1.24.1](https://github.com/SkeLLLa/klopit/compare/v1.24.0...v1.24.1) (2026-05-04)

### 🛠 Fixes

* **deps:** bump unpdf from 1.6.0 to 1.6.2 ([e0f2860](https://github.com/SkeLLLa/klopit/commit/e0f28608090d9645aefa09320a731a81c37f07fc))

## [1.24.0](https://github.com/SkeLLLa/klopit/compare/v1.23.3...v1.24.0) (2026-05-01)

### 🚀 Features

* organise docs & add shared components ([fda2a0b](https://github.com/SkeLLLa/klopit/commit/fda2a0bdfb200e1c9020f4ad9d2de0aeb8b11e18))

## [1.23.3](https://github.com/SkeLLLa/klopit/compare/v1.23.2...v1.23.3) (2026-04-30)

### 🛠 Fixes

* support rich ppl who have >100k shares ([fa8adf2](https://github.com/SkeLLLa/klopit/commit/fa8adf2b3ba1bde17c8e82360795ec39beba5f6e))

## [1.23.2](https://github.com/SkeLLLa/klopit/compare/v1.23.1...v1.23.2) (2026-04-30)

### 🛠 Fixes

* **tax:** fifo js math ([77855f6](https://github.com/SkeLLLa/klopit/commit/77855f6449b12396d3000ee7576fdac0dedf7e11))

## [1.23.1](https://github.com/SkeLLLa/klopit/compare/v1.23.0...v1.23.1) (2026-04-29)

### 🛠 Fixes

* ai-bots instructions ([d640d75](https://github.com/SkeLLLa/klopit/commit/d640d754e20af1a60c2147abc1be1cfdbc44738a))
* lint ([78ce8a6](https://github.com/SkeLLLa/klopit/commit/78ce8a60b0f1b410bd5373808d33c7b9810a0ac5))
* lint ([e875906](https://github.com/SkeLLLa/klopit/commit/e875906bd85df51e346ab59fa3863b35c0ca86e5))

## [1.23.0](https://github.com/SkeLLLa/klopit/compare/v1.22.2...v1.23.0) (2026-04-28)

### 🚀 Features

* a11y and ai visibility. ([ab04508](https://github.com/SkeLLLa/klopit/commit/ab0450889f204326dfc4e1414786315c60cead40))

## [1.22.2](https://github.com/SkeLLLa/klopit/compare/v1.22.1...v1.22.2) (2026-04-28)

### 🛠 Fixes

* actualize links ([b51031b](https://github.com/SkeLLLa/klopit/commit/b51031b9646bbcd965bf3934e95cfe1f90b49cb2))

## [1.22.1](https://github.com/SkeLLLa/klopit/compare/v1.22.0...v1.22.1) (2026-04-27)

### 🛠 Fixes

* republish pages ([78dc333](https://github.com/SkeLLLa/klopit/commit/78dc333b43e76636c35be34fa047aa6640b95aff))

### 📔 Docs

* add contributors links to docs ([6d686bb](https://github.com/SkeLLLa/klopit/commit/6d686bb037966ebdd3eaa6755c765029f694afa4))

## [1.22.0](https://github.com/SkeLLLa/klopit/compare/v1.21.0...v1.22.0) (2026-04-27)

### 🚀 Features

* adr fees and fix 31.12 bug ([b897b79](https://github.com/SkeLLLa/klopit/commit/b897b79e0588a6c115b9495a16c7c74ed37e48ff))

## [1.21.0](https://github.com/SkeLLLa/klopit/compare/v1.20.1...v1.21.0) (2026-04-27)

### 🚀 Features

* seo & meta info ([73e62e3](https://github.com/SkeLLLa/klopit/commit/73e62e328b4b919906f48e42fd8babdc65ca350e))

### 🧾 Other

* **deps-dev:** bump the all-minor-patch group across 1 directory with 11 updates ([5368c35](https://github.com/SkeLLLa/klopit/commit/5368c357524ad5ffbebb30b6b86161efccf99579))

## [1.20.1](https://github.com/SkeLLLa/klopit/compare/v1.20.0...v1.20.1) (2026-04-27)

### 🛠 Fixes

* **dashboard:** add a note about rounding ([3f505fc](https://github.com/SkeLLLa/klopit/commit/3f505fc41eb429791bc85144a66137e325c80d0a))
* **deps:** bump @unovis/ts from 1.6.4 to 1.6.5 ([09defbf](https://github.com/SkeLLLa/klopit/commit/09defbf2bebef42ed2922a02938e8902c33bc3df))
* **deps:** bump svelte from 5.55.3 to 5.55.5 ([a5c1d47](https://github.com/SkeLLLa/klopit/commit/a5c1d47c169a73f23352428c4cdf5d688b51374d))

### 🧾 Other

* **deps:** bump dependabot/fetch-metadata in the all-actions group ([a7f3a31](https://github.com/SkeLLLa/klopit/commit/a7f3a31b1683c40f13dfb932f1c7cfb1e62afae0))

## [1.20.0](https://github.com/SkeLLLa/klopit/compare/v1.19.0...v1.20.0) (2026-04-27)

### 🛠 Fixes

* align translations with pit-38 form ([4470ac9](https://github.com/SkeLLLa/klopit/commit/4470ac991931557730de703e7c74dc844a1f98d6))

### 🚀 Features

* **tax:** improve PIT/ZG, align docs, UX tax form improvements ([ebc3fdf](https://github.com/SkeLLLa/klopit/commit/ebc3fdf31512b9e7fa99b61cb10733c5ba8cf3f3))

## [1.19.0](https://github.com/SkeLLLa/klopit/compare/v1.18.1...v1.19.0) (2026-04-27)

### 🚀 Features

* add logging ([05c242f](https://github.com/SkeLLLa/klopit/commit/05c242fcc8cef23979f560032e490cb539edc816))

## [1.18.1](https://github.com/SkeLLLa/klopit/compare/v1.18.0...v1.18.1) (2026-04-26)

### 🛠 Fixes

* **security:** bump deps ([87b37d7](https://github.com/SkeLLLa/klopit/commit/87b37d75525fa26164da6489611e16deb3f206fc))

## [1.18.0](https://github.com/SkeLLLa/klopit/compare/v1.17.0...v1.18.0) (2026-04-26)

### 🛠 Fixes

* review ([534366b](https://github.com/SkeLLLa/klopit/commit/534366b39c58de5e31f33ff15d7d0834cac8aeee))
* **ibi:** accept Total Fees lines without parenthetical note ([0cc0082](https://github.com/SkeLLLa/klopit/commit/0cc00826825ec6f84be83988670f1ba99fbafefb))
* **ibi:** capture multi-word Company names in ESPP/RSU parsers ([82b2f66](https://github.com/SkeLLLa/klopit/commit/82b2f66f7f1858d4c47445222776de2224bd721f))

### 📔 Docs

* extract attributions to dedicated file ([88ab8ea](https://github.com/SkeLLLa/klopit/commit/88ab8ea207c84a06fef8145cb34197514d27b4ab))

### ✂️ Refactor

* **ibi:** extract formatDateLabel helper, drop test type casts ([6ef38ea](https://github.com/SkeLLLa/klopit/commit/6ef38eab6cfb17602eab6f6a9716ed0f46299880))

### 🚀 Features

* **ibi:** add company-name to ticker mapping ported from pit-38 ([7bb84b2](https://github.com/SkeLLLa/klopit/commit/7bb84b24c7aaa63e31deeca511a14b7922d9e8b0))
* **ibi:** extract Plan field as audit metadata on IBI trades ([bf47c0a](https://github.com/SkeLLLa/klopit/commit/bf47c0a9ed17a366c208d8ad9663601b2b1d05d1))
* **ibi:** include bogus date string in unparseable-date warnings ([4ed95a6](https://github.com/SkeLLLa/klopit/commit/4ed95a6948d7f66d9d33cf3ee78019909bf54c12))
* **ibi:** resolve Company field through name-to-ticker map ([2557967](https://github.com/SkeLLLa/klopit/commit/25579671655ca4a596847599916bc1f99efdd264))

## [1.17.0](https://github.com/SkeLLLa/klopit/compare/v1.16.0...v1.17.0) (2026-04-22)

### 🚀 Features

* **schwab:** trigger release for Schwab parser ([9126808](https://github.com/SkeLLLa/klopit/commit/91268088d43aaa94c4e054ae5208d076df938979))

## [1.16.0](https://github.com/SkeLLLa/klopit/compare/v1.15.0...v1.16.0) (2026-04-22)

### 🛠 Fixes

* review ([4cebedf](https://github.com/SkeLLLa/klopit/commit/4cebedfd2af845de78bed47b7ef82c2dfc75634d))
* **tax:** dp upgrade and proceeds recalculations ([5922cd2](https://github.com/SkeLLLa/klopit/commit/5922cd24c98a13bcd2bdf827f80883a0ce3cfd0c))
* **tax:** ISIN lookup & missing pit-38 poz ([8867cca](https://github.com/SkeLLLa/klopit/commit/8867cca68ecc8ad3dd1595ecc23d0544a53075f0))

### 🚀 Features

* **pit-zg:** add reporting option ([fbb076d](https://github.com/SkeLLLa/klopit/commit/fbb076d80b7a24a1e7e3ed5b4e6a29334e0fed6f))

## [1.15.0](https://github.com/SkeLLLa/klopit/compare/v1.14.1...v1.15.0) (2026-04-22)

### 🛠 Fixes

* **parser:** address Copilot review comments on confirmation parser ([00d6b3d](https://github.com/SkeLLLa/klopit/commit/00d6b3dea3c3fb9f600e45fd0d1d197a6747c3c1))
* **parser:** fix restrict-template-expressions and prettier ([e703210](https://github.com/SkeLLLa/klopit/commit/e7032109675829eec870d59cb898d9390396c105))
* **parser:** resolve lint and prettier errors from CI ([822ffb4](https://github.com/SkeLLLa/klopit/commit/822ffb4888df331ee1e86e53f6f78197170feae4))

### 🚀 Features

* **parser:** add IBI Capital Confirmation of Sale parser ([bf1847f](https://github.com/SkeLLLa/klopit/commit/bf1847f5292112530563df69388915a029078f88))

## [1.14.1](https://github.com/SkeLLLa/klopit/compare/v1.14.0...v1.14.1) (2026-04-20)

### 🛠 Fixes

* **ui:** more fancy homepage ([e7ab05e](https://github.com/SkeLLLa/klopit/commit/e7ab05ebb7ad217c43e410da15a71563448924df))

## [1.14.0](https://github.com/SkeLLLa/klopit/compare/v1.13.3...v1.14.0) (2026-04-20)

### 🚀 Features

* **ui:** add dedicated docs page ([b5b5bb4](https://github.com/SkeLLLa/klopit/commit/b5b5bb4e519f60447d74e59a6876ea10dc689f69))

## [1.13.3](https://github.com/SkeLLLa/klopit/compare/v1.13.2...v1.13.3) (2026-04-20)

### 🛠 Fixes

* add languages to jsonld ([b4c63c8](https://github.com/SkeLLLa/klopit/commit/b4c63c855fe8bc05a3bd043f5ea828208a063a7b))

### 🧾 Other

* **deps:** bump actions/upload-pages-artifact in the all-actions group ([7939c06](https://github.com/SkeLLLa/klopit/commit/7939c06dfe59cf812d720add9ba84924ec70b839))

## [1.13.2](https://github.com/SkeLLLa/klopit/compare/v1.13.1...v1.13.2) (2026-04-19)

### 🛠 Fixes

* **ui:** descriptions and i18n ([ae263d7](https://github.com/SkeLLLa/klopit/commit/ae263d70abbffda770e1a02d9e10b9b61bfd0e41))
* **ui:** page descriptions and i18n ([63f5535](https://github.com/SkeLLLa/klopit/commit/63f5535eb409757b45169851310740f4ed4090b6))

## [1.13.1](https://github.com/SkeLLLa/klopit/compare/v1.13.0...v1.13.1) (2026-04-19)

### 🛠 Fixes

* **ui:** homepage ux improvements ([e527684](https://github.com/SkeLLLa/klopit/commit/e52768469df7f9f2418d30f93a1ca6f34f6e812b))

## [1.13.0](https://github.com/SkeLLLa/klopit/compare/v1.12.0...v1.13.0) (2026-04-19)

### 🚀 Features

* **ibi:** add RSU statement parser and user guide ([644b549](https://github.com/SkeLLLa/klopit/commit/644b54998da05870594164fec6c18a9814440b4a))

## [1.12.0](https://github.com/SkeLLLa/klopit/compare/v1.11.1...v1.12.0) (2026-04-19)

### 🛠 Fixes

* lint ([29fb71b](https://github.com/SkeLLLa/klopit/commit/29fb71b628d683788ecf568298191155bbe94a9f))
* svelte warnings on init ([bea031c](https://github.com/SkeLLLa/klopit/commit/bea031c49d717a9c06a7315b007d044a1868f73c))
* **country-mapping:** satisfy Dexie IndexableTypeArray return type for empty fallback ([6696afa](https://github.com/SkeLLLa/klopit/commit/6696afa105aee7326c2ea6ebb5dc270243246e8e))
* **data:** use interface for TabCounts to satisfy ESLint ([13e2b5d](https://github.com/SkeLLLa/klopit/commit/13e2b5dd0ef69750b1a69e636117a75c893a51b4))
* **i18n:** update PIT-38 form version from (17) to (18) ([94c2d56](https://github.com/SkeLLLa/klopit/commit/94c2d560009774dd37ce90013da755ba841ff1d7))
* **i18n:** use imperative verb in UK transparency banner CTA ([bbebf11](https://github.com/SkeLLLa/klopit/commit/bbebf11367e4560268259457eb136d68c9d912be))
* **ibi:** flag missing Total Fees instead of silently defaulting to 0 ([7a42142](https://github.com/SkeLLLa/klopit/commit/7a4214234da205c3c3330a52e8d6d2e111757b07))
* **nbp:** correct TimeoutError handling, native Error.cause, export timeout constant ([12b2c3c](https://github.com/SkeLLLa/klopit/commit/12b2c3cc12e14737cf2d4a02f9d6edffbcd583d2))

### 🚀 Features

* **dashboard:** add [#trades](https://github.com/SkeLLLa/klopit/issues/trades)/[#dividends](https://github.com/SkeLLLa/klopit/issues/dividends) anchors and link W-8BEN warning ([ea7c371](https://github.com/SkeLLLa/klopit/commit/ea7c371ab299478621d4852724709b66267ff986))
* **dividends:** add manual entry form component ([f45ab0d](https://github.com/SkeLLLa/klopit/commit/f45ab0d9d02d8db4841c196db6b306df02265e1b))
* **dividends:** add service layer for manual CRUD ([a809b09](https://github.com/SkeLLLa/klopit/commit/a809b099356bdb5b5f91b13d6539869f21154761))
* **dividends:** wire DividendForm into DividendsTable (add/edit) ([b8dfc41](https://github.com/SkeLLLa/klopit/commit/b8dfc4168810b167e4b606a44cced4e7ec2282de))
* **docs:** add /docs/ibkr/w8ben page with nav and breadcrumb ([3e2d5a6](https://github.com/SkeLLLa/klopit/commit/3e2d5a6a15530cf5d0d024e464abeb3f165fba73))
* **docs:** link W-8BEN on /docs/ibkr and note upcoming brokers ([a7b0474](https://github.com/SkeLLLa/klopit/commit/a7b0474767962d38cb855b6ff99e2d24961712f6))
* **home:** add transparency feature card ([8858d02](https://github.com/SkeLLLa/klopit/commit/8858d0289e502adb3369992ab72d4c4c784d95f7))
* **i18n:** add keys for transparency, multi-broker, and W-8BEN doc ([33a7c9c](https://github.com/SkeLLLa/klopit/commit/33a7c9ce933e2d983862d395781e30a59acc33c3))
* **nbp:** add 10s fetch timeout with typed NbpFetchError ([b61e6c1](https://github.com/SkeLLLa/klopit/commit/b61e6c1a4db6a2a7583e7ca89d5effc50aa21f8c))
* **parsers:** add locale-aware parseDecimalLocale, document IBKR-specific assumptions ([b0f3e6e](https://github.com/SkeLLLa/klopit/commit/b0f3e6e65bfc242453f4eddfdb323c0b7ddc2f7a))
* **tax-form:** add transparency banner and section-to-dashboard links ([2e23638](https://github.com/SkeLLLa/klopit/commit/2e23638f78acd479a08c807f94651648768b03f5))
* **trade-form:** translate validation error strings ([6eb313b](https://github.com/SkeLLLa/klopit/commit/6eb313bdbcb7d9545b2ebacbd483bad9957bc5b0))

### 📔 Docs

* highlight transparency, W-8BEN, and parser plugin architecture ([001156f](https://github.com/SkeLLLa/klopit/commit/001156f7a43f3f72818571a3bd4003a7d7a359f2))
* update ([7517ce4](https://github.com/SkeLLLa/klopit/commit/7517ce4d5b1c673028948bdc17bf0093b3ca1a05))

### ✂️ Refactor

* **data:** remove unsafe m-as-Record casts, use typed Paraglide calls directly ([86dd21d](https://github.com/SkeLLLa/klopit/commit/86dd21d5d9f2fba8635f6d82d427c9cdee90edfe))
* **import:** share import loop between dialog and panel ([94c6720](https://github.com/SkeLLLa/klopit/commit/94c67203838ae51c8d49626bb5f41288657c4f6a))
* **parsers:** centralize ALL_PARSERS barrel, registry consumes list ([ccf591f](https://github.com/SkeLLLa/klopit/commit/ccf591ff55e46361aff7aed83d700579a702efb9))
* **parsers:** drop `as BrokerId` casts using typed constants ([946b93f](https://github.com/SkeLLLa/klopit/commit/946b93fbbfee61914e21c11855d196cd50d02bc7))
* **prior-losses:** reuse DeleteConfirm dialog for consistent a11y ([702a173](https://github.com/SkeLLLa/klopit/commit/702a17375859dd7b88439ae1ee1b7c3ff43a6e5f))
* **routes:** drop redundant \$effect around pageTitle.set ([7fdc3fe](https://github.com/SkeLLLa/klopit/commit/7fdc3fea2433d6e75211a1201358a53009355ee1))
* **routes:** extract useSessionBootstrap, remove 4-way duplication ([03c12bd](https://github.com/SkeLLLa/klopit/commit/03c12bd8d9882058614fa4a1a6b3f6b6c23c198d))
* **skipped-rows:** extract kindLabel to shared util ([b8246c0](https://github.com/SkeLLLa/klopit/commit/b8246c08ec60a79cc2b485296376abb4c07aea7d))
* **TradeForm:** init local state from props once; drop fragile sync $effect ([8ea1fae](https://github.com/SkeLLLa/klopit/commit/8ea1faee921442af54ccfa0845677ed41b21325c))

### ⏩ Performance

* **country-mapping:** use compound-index uniqueKeys instead of full array scan ([9b90cc0](https://github.com/SkeLLLa/klopit/commit/9b90cc0d148c08f44a4fa6692401f0f5c0e312ec))
* **dashboard:** pre-map timestamps before sort to avoid per-compare Date alloc ([fb0b670](https://github.com/SkeLLLa/klopit/commit/fb0b670b3955dde6cd5f7a9c7ab3748a6ea831d4))
* **data:** merge 6 count queries into one Dexie transaction ([91af4ad](https://github.com/SkeLLLa/klopit/commit/91af4ada4691a9f9d51f45e29feac024131cee1a))
* **opp-donation:** debounce KRS/details persistence to 400ms ([7f5a01a](https://github.com/SkeLLLa/klopit/commit/7f5a01ac0b3cf2964eeb7cbddcc9fe2848fe0dc6))

## [1.11.1](https://github.com/SkeLLLa/klopit/compare/v1.11.0...v1.11.1) (2026-04-18)

### 🛠 Fixes

* **ui:** make scroll not so ugly ([70d72d9](https://github.com/SkeLLLa/klopit/commit/70d72d97f6d7eb62d2a2c84f18677bdced3993f1))

## [1.11.0](https://github.com/SkeLLLa/klopit/compare/v1.10.0...v1.11.0) (2026-04-18)

### 🛠 Fixes

* ibi refactoring and pit 38 general info ([e09607d](https://github.com/SkeLLLa/klopit/commit/e09607de6017af7b2b8c14979420126ec005bcfc))
* lint ([bf26349](https://github.com/SkeLLLa/klopit/commit/bf2634991e592c881d13aa03f9b5f3458659f090))

### 🚀 Features

* SEO/home improvements and IBI broker support ([a9b9511](https://github.com/SkeLLLa/klopit/commit/a9b9511e14f717eb952b966d1f01a758c0cb3c1b))

## [1.10.0](https://github.com/SkeLLLa/klopit/compare/v1.9.0...v1.10.0) (2026-04-16)

### 🚀 Features

* country and curency exposure graphs ([abea759](https://github.com/SkeLLLa/klopit/commit/abea7595c491697ea391c7c8e8b9a00874724777))

## [1.9.0](https://github.com/SkeLLLa/klopit/compare/v1.8.2...v1.9.0) (2026-04-16)

### 🚀 Features

* **tax:** add support for interest rates ([2497065](https://github.com/SkeLLLa/klopit/commit/2497065d6ab1131583d8ed18dbd74de44c20dc5b))

## [1.8.2](https://github.com/SkeLLLa/klopit/compare/v1.8.1...v1.8.2) (2026-04-15)

### 🛠 Fixes

* rm millennium ([ca11aa5](https://github.com/SkeLLLa/klopit/commit/ca11aa593bbbd7b9278b69951b539122ba427626))

## [1.8.1](https://github.com/SkeLLLa/klopit/compare/v1.8.0...v1.8.1) (2026-04-15)

### 🛠 Fixes

* **parser:** capture headers per section ([25a483e](https://github.com/SkeLLLa/klopit/commit/25a483e635cfd160fbd9bcaa982ce5f0d0502d4d))

## [1.8.0](https://github.com/SkeLLLa/klopit/compare/v1.7.0...v1.8.0) (2026-04-15)

### 🚀 Features

* show skipped rows ([f03bb28](https://github.com/SkeLLLa/klopit/commit/f03bb289774ba7f79c70d0a7398278123bf7575c))

## [1.7.0](https://github.com/SkeLLLa/klopit/compare/v1.6.0...v1.7.0) (2026-04-14)

### 🛠 Fixes

* lint stuff ([fa0c436](https://github.com/SkeLLLa/klopit/commit/fa0c436855786bc3ea5c490d72137895a24be03b))

### ✂️ Refactor

* **dashboard:** use pre-computed tax fields and aggregates module ([5406941](https://github.com/SkeLLLa/klopit/commit/540694100c328ee14225701bf6256b54d8936ab7))
* **tax:** use aggregates module in calculator, pit38, and pit-zg ([980893b](https://github.com/SkeLLLa/klopit/commit/980893b1f834ce6e481d2cc9bb781b90cca569cf))

### 🚀 Features

* **db:** bump Dexie to v7 with database wipe for per-row tax fields ([b4ccd85](https://github.com/SkeLLLa/klopit/commit/b4ccd856d6f12dc26b831e0ecf15494ef8ca3ccc))
* **tax:** add per-row tax fields to types and aggregates module ([4431888](https://github.com/SkeLLLa/klopit/commit/4431888115fd73e8c53dd271dbe77681255b82ab))
* **tax:** populate per-row tax fields on DividendResult and TradeResult ([6a0c1a3](https://github.com/SkeLLLa/klopit/commit/6a0c1a396397fc3ac9265e9d7657205823aad369))

## [1.6.0](https://github.com/SkeLLLa/klopit/compare/v1.5.0...v1.6.0) (2026-04-14)

### 🛠 Fixes

* lint ([364690a](https://github.com/SkeLLLa/klopit/commit/364690a459236897c038b8e968168bfb583d8883))

### 🚀 Features

* **dashboard:** add W-8BEN lapse & no country warns ([8c28ffd](https://github.com/SkeLLLa/klopit/commit/8c28ffd40396efb46a0ab0b112270e7e49813f2a))

## [1.5.0](https://github.com/SkeLLLa/klopit/compare/v1.4.2...v1.5.0) (2026-04-13)

### 🚀 Features

* **tax:** add prior losses handling ([4f97dca](https://github.com/SkeLLLa/klopit/commit/4f97dca272938c461b4e9b38de8721222e4e8003))

## [1.4.2](https://github.com/SkeLLLa/klopit/compare/v1.4.1...v1.4.2) (2026-04-13)

### 🛠 Fixes

* **dashboard:** add capped witholding tax ([7ce7124](https://github.com/SkeLLLa/klopit/commit/7ce71245bf5e54e8c63f81ca09b295531734851a))

## [1.4.1](https://github.com/SkeLLLa/klopit/compare/v1.4.0...v1.4.1) (2026-04-13)

### 🛠 Fixes

* **dashboard:** display properly capped taxes ([a4c34a1](https://github.com/SkeLLLa/klopit/commit/a4c34a19fb7392b5e1e8fffa37d315f235117b00))

## [1.4.0](https://github.com/SkeLLLa/klopit/compare/v1.3.0...v1.4.0) (2026-04-13)

### 🚀 Features

* add all DTT rates ([e6d9079](https://github.com/SkeLLLa/klopit/commit/e6d9079dbcf59fa90aeaca3cd87b3189d7f0e22a))
* **tax:** add Norway DTT rate and link official treaty list ([f52aa8e](https://github.com/SkeLLLa/klopit/commit/f52aa8e4b1df03649396f1ebe60ae5938d667ecf))
* **tax:** add treaty-based dividend withholding cap map ([c0fa358](https://github.com/SkeLLLa/klopit/commit/c0fa358ad924ddea1a1646f9104e96a4c673d758))
* **tax:** cap dividend credit by DTT rate in buildSummary ([5fe9208](https://github.com/SkeLLLa/klopit/commit/5fe9208803fd7de352247f870a4974ff27683853))
* **tax:** cap dividend credit by DTT rate in PIT/ZG per-country ([882412a](https://github.com/SkeLLLa/klopit/commit/882412ac1602093fe8ce25fbc880475921b809d6))

### 📔 Docs

* document DTT-based dividend credit cap in HOW-IT-WORKS ([c4af36e](https://github.com/SkeLLLa/klopit/commit/c4af36ecbb8cfc95a195bf44ad11700c279cf2ed))
* **i18n:** update faq_08 to describe DTT-based dividend cap ([ef8cc47](https://github.com/SkeLLLa/klopit/commit/ef8cc479d0a405fb50e55ab7d51f0da427827fce))

## [1.3.0](https://github.com/SkeLLLa/klopit/compare/v1.2.7...v1.3.0) (2026-04-13)

### 🚀 Features

* add stale bar to dashboard as well ([62c23bb](https://github.com/SkeLLLa/klopit/commit/62c23bb619d08d37ed57b620ba499fea41a35761))
* **data:** show recalculate button in ActionBar when results are stale ([477caed](https://github.com/SkeLLLa/klopit/commit/477caede7809f80f3e5475576946ff0536beea38))
* **db:** add dataUpdatedAt and calculatedAt to SessionRecord (schema v4) ([01ab431](https://github.com/SkeLLLa/klopit/commit/01ab43141e278a70ba09bfc5a697e6d4d93ebb20))
* **db:** bump session dataUpdatedAt via Dexie hooks on source tables ([71ab149](https://github.com/SkeLLLa/klopit/commit/71ab149fb58eda150f7c8ea68c532f73b47b5a78))
* **i18n:** add stale recalculation prompt strings ([7bf887e](https://github.com/SkeLLLa/klopit/commit/7bf887e60948dbaf6936a14590e49a386b0fcafc))
* **session:** allow updating dataUpdatedAt and calculatedAt ([a0e0986](https://github.com/SkeLLLa/klopit/commit/a0e09863b029de0ca791c31344cd9b6b0658d3e6))
* **stale:** add session staleness predicate helper ([fc8e5e3](https://github.com/SkeLLLa/klopit/commit/fc8e5e30ad581343555c352679f08584a4c87187))
* **tax-form:** show stale banner above PIT-38 when data has changed ([41cee56](https://github.com/SkeLLLa/klopit/commit/41cee560ce59689b4bbd4fbe04cf2cae7a0ab4c2))
* **tax:** record calculatedAt timestamp on session ([c1219eb](https://github.com/SkeLLLa/klopit/commit/c1219eb6a740eef7af71efa02e137f1d235fb06e))

### 🛠 Fixes

* match project lint conventions in stale helper and db hooks ([ef10123](https://github.com/SkeLLLa/klopit/commit/ef10123256e5dc59bfdb77c20b1250ab23d9b9bd))
* **i18n:** fink crazy escaping ([4b48301](https://github.com/SkeLLLa/klopit/commit/4b48301479fc354008d3efee5fa9ebf3bd9760ae))

### 🧾 Other

* apply lint/prettier fixups from earlier commits ([26519c1](https://github.com/SkeLLLa/klopit/commit/26519c19fbd36fec15a43e641764ff068c88e157))

## [1.2.7](https://github.com/SkeLLLa/klopit/compare/v1.2.6...v1.2.7) (2026-04-13)

### 🛠 Fixes

* **report:** manual adding trades ([4abd841](https://github.com/SkeLLLa/klopit/commit/4abd841183028ab7f1d0230c10e6fc6338799fee))

## [1.2.6](https://github.com/SkeLLLa/klopit/compare/v1.2.5...v1.2.6) (2026-04-12)

### 🛠 Fixes

* replace font and inlang config ([368006b](https://github.com/SkeLLLa/klopit/commit/368006b25301e197250ca008cd00e88c559d4110))

## [1.2.5](https://github.com/SkeLLLa/klopit/compare/v1.2.4...v1.2.5) (2026-04-12)

### 🛠 Fixes

* **i18n:** link to fink translations ([b81ea2a](https://github.com/SkeLLLa/klopit/commit/b81ea2acc9721b2149c128c7bcce375d6dadf809))

## [1.2.4](https://github.com/SkeLLLa/klopit/compare/v1.2.3...v1.2.4) (2026-04-12)

### 🛠 Fixes

* **routing:** 404 with trailing slash ([20c4259](https://github.com/SkeLLLa/klopit/commit/20c42594271b1fb98fef0aded11ef50adfd3b3d3))

## [1.2.3](https://github.com/SkeLLLa/klopit/compare/v1.2.2...v1.2.3) (2026-04-12)

### 🛠 Fixes

* **navbar:** reload flickering and highlight ([2c696ad](https://github.com/SkeLLLa/klopit/commit/2c696ad578f9ba81990bde0b5b7005902599fcf2))

## [1.2.2](https://github.com/SkeLLLa/klopit/compare/v1.2.1...v1.2.2) (2026-04-12)

### 🛠 Fixes

* navigation on mobile ([d342ec7](https://github.com/SkeLLLa/klopit/commit/d342ec79bdae8faed8716b71408fd419c514413e))

## [1.2.1](https://github.com/SkeLLLa/klopit/compare/v1.2.0...v1.2.1) (2026-04-12)

### 🛠 Fixes

* pages publishing job ([8c9347b](https://github.com/SkeLLLa/klopit/commit/8c9347b61011223cc0f6dc740d446b4f2852c887))

### 📔 Docs

* note on naming origin ([f1ea527](https://github.com/SkeLLLa/klopit/commit/f1ea52738c9d78323c5ec7c4e4286f798341362f))

## [1.2.0](https://github.com/SkeLLLa/klopit/compare/v1.1.2...v1.2.0) (2026-04-12)

### 🚀 Features

* add breadcrumbs for easier navigation ([56ee4b5](https://github.com/SkeLLLa/klopit/commit/56ee4b5dd8b7e17e7720a4364d655fae4adfc517))

## [1.1.2](https://github.com/SkeLLLa/klopit/compare/v1.1.1...v1.1.2) (2026-04-12)

### 🛠 Fixes

* **metainfo:** incorrect urls ([72114c4](https://github.com/SkeLLLa/klopit/commit/72114c4d562307f740a8c821474bd82e5e14bdd3))

## [1.1.1](https://github.com/SkeLLLa/klopit/compare/v1.1.0...v1.1.1) (2026-04-12)

### 🛠 Fixes

* menu reorder ([df0a40a](https://github.com/SkeLLLa/klopit/commit/df0a40a10e2bcb5bc4eeb9e5dfbf51560148243b))

### 🧾 Other

* **deps-dev:** bump the all-minor-patch group with 2 updates ([ae86cae](https://github.com/SkeLLLa/klopit/commit/ae86cae0248a3b52903da2f90fdaa85797ef5406))

## [1.1.0](https://github.com/SkeLLLa/klopit/compare/v1.0.2...v1.1.0) (2026-04-12)

### 🛠 Fixes

* use typeid to allow work on http localhost ([1555571](https://github.com/SkeLLLa/klopit/commit/15555714f28ecf78345df2b5b2cfdd5e8c7c2263))

### 🚀 Features

* add proper cname ([ef16813](https://github.com/SkeLLLa/klopit/commit/ef1681369b8da916e7e56526b5e0380dcc9a33c9))

## [1.0.2](https://github.com/SkeLLLa/klopit/compare/v1.0.1...v1.0.2) (2026-04-12)

### 🛠 Fixes

* build release ([ef67849](https://github.com/SkeLLLa/klopit/commit/ef67849b28e65ae598831271c4454563a443efcb))

### 🧾 Other

* bump mise tools ([73dceb4](https://github.com/SkeLLLa/klopit/commit/73dceb4b022862b574141c67360bcb1d0efd273f))

## [1.0.1](https://github.com/SkeLLLa/klopit/compare/v1.0.0...v1.0.1) (2026-04-12)

### 🛠 Fixes

* **deps:** bump svelte from 5.55.2 to 5.55.3 ([b33f8e0](https://github.com/SkeLLLa/klopit/commit/b33f8e0858e4284b737ccb239b6e7bc4cfeba521))

## 1.0.0 (2026-04-12)

### 🧾 Other

* **deps-dev:** bump @types/node from 24.12.2 to 25.6.0 ([7b2552c](https://github.com/SkeLLLa/klopit/commit/7b2552c70fa39c5b79923a6b8773eb72213ea974))

### 🛠 Fixes

* eslint errors ([c157eba](https://github.com/SkeLLLa/klopit/commit/c157eba3ecf127aa15119da8f08c5feab2b31104))
* **lint:** add global app_version ([20811a5](https://github.com/SkeLLLa/klopit/commit/20811a5f29d4d457dc5c522dc31f80f1a1fa06c3))
* **security:** GHSA-pxg6-pf52-xh8x ([c991291](https://github.com/SkeLLLa/klopit/commit/c9912912545e150d1de35ecefcbc40a4f3ecc194))

### 🚀 Features

* add github releases and changelog ([adc21f7](https://github.com/SkeLLLa/klopit/commit/adc21f7cc98dd8f1fbbab17b7d9c2264e0a9f4c3))
* add version to header ([041764f](https://github.com/SkeLLLa/klopit/commit/041764fb2256b6a4cc4a20f34be93e7b59db01c7))
* initial release ([36430c0](https://github.com/SkeLLLa/klopit/commit/36430c067fbde8dac996951a3846971fdeb45f66))

# Changelog
