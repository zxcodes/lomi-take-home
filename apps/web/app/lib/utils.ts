import { createCn } from "cn/config";

// The theme adds type sizes, weights and shadows that Tailwind's defaults do not know. Without
// them, `text-ui text-muted-foreground` merges as two colours and drops the size.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["2xs", "name", "code", "ui", "title", "value"] }],
      "font-weight": [{ font: ["book", "strong"] }],
      // A background image, not a colour: otherwise `bg-brand bg-sheen` drops the brand fill.
      "bg-image": [{ bg: ["sheen"] }],
      shadow: [
        {
          shadow: [
            "edge",
            "panel",
            "plate",
            "raised",
            "overlay",
            "control",
            "inset",
            "inset-hover",
            "track",
            "thumb",
          ],
        },
      ],
    },
  },
});
