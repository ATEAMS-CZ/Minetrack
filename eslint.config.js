import neostandard from 'neostandard'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  {
    ignores: ['dist/']
  },
  ...neostandard({
    env: ['browser'],
    ts: true
  }),
  {
    files: ['assets/src/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended
  }
]
