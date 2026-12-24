// `npm run lint`: it looks for mistakes, mostly in how React's hooks are used, and says nothing about layout. Don't add
// a formatter: the tools' files are shared with ClassKernel, and every changed line there makes the next sync harder.
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "scripts", "public"] },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [tseslint.configs.base],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
);
