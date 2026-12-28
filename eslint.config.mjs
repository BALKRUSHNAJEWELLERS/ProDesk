import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  prettier,
  {
    // Architecture boundary: UI code must never reach into server or generated DB code.
    files: ["src/components/**/*.js", "src/pwa/**/*.js"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "@/generated/*", "@prisma/*"],
              message:
                "UI code must not import server-only modules. Call an API route or a Server Component instead.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportDeclaration[source.value='lucide-react'] > ImportNamespaceSpecifier",
          message: "Name the icons you need: the whole library is 900 kB in every browser.",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    "desktop/dist/**",
    "desktop/node_modules/**",
  ]),
]);

export default eslintConfig;
