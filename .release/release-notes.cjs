// conventional-changelog-conventionalcommits orders sections as listed in `types`.
module.exports = [
  '@semantic-release/release-notes-generator',
  {
    preset: 'conventionalcommits',
    writerOpts: {
      commitsSort: 'header',
    },
    presetConfig: {
      types: [
        { type: 'feat', section: '🚀 Features' },
        { type: 'fix', section: '🛠 Fixes' },
        { type: 'perf', section: '⏩ Performance' },
        { type: 'docs', section: '📔 Docs', effect: 'changelog' },
        { type: 'revert', section: '🙅‍️ Reverts' },
        { type: 'refactor', section: '✂️ Refactor', effect: 'changelog' },
        { type: 'chore', section: '🧾 Other', effect: 'changelog' },
        { type: 'example', section: '📝 Examples', effect: 'changelog' },
        { type: 'build', section: '🐙 CI/CD', effect: 'hidden' },
        { type: 'ci', section: '🐙 CI/CD', effect: 'hidden' },
        { type: 'style', section: '💈 Style', effect: 'hidden' },
        { type: 'test', section: '🧪 Tests', effect: 'hidden' },
      ],
    },
  },
];
