declare module "*.md" {
  import type { ComponentType } from "react";
  import type { MDXComponents } from "mdx/types";
  export const frontmatter: Record<string, unknown>;
  const MDXContent: ComponentType<{ components?: MDXComponents }>;
  export default MDXContent;
}

declare module "*.css" {
  const text: string;
  export default text;
}
