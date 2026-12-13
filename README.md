# davi-1337.github.io

## Link previews

After adding or editing a post, run these commands from the repository root.

```sh
uv run _tools/social.py
uv run _tools/social.py --check
```

The generator reads each post’s heading, opening paragraphs, tag, date and language. Write a short summary in the page’s description meta tag. That summary appears above the image, while the image quotes the opening lines.

The two home pages and all posts get static Open Graph and X metadata. Each card has a standalone SVG and a 1200 × 630 PNG in `assets/social/`. Include both files and the updated HTML when publishing. The check exits with an error if any of them are stale.
