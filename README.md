# cs

The class site for MYP Digital Design and DP Computer Science, styled to match jaeo.net.

## Putting it online

1. Create a repo called `cs` under JAEOStudios and upload everything in this folder, including the empty `.nojekyll` file.
2. In the repo, go to **Settings → Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. For `learn.jaeo.net`, type it under **Custom domain** on that same page, then add a CNAME record in Cloudflare named `learn` pointing to `jaeostudios.github.io` (DNS only, grey cloud). Tick **Enforce HTTPS** once the certificate is ready.

## What each file does

| File | Purpose |
| --- | --- |
| `index.html` | Home page with the two course cards and the Updates box |
| `myp.html`, `dp.html` | Course pages, filled in from the repos by `js/course.js` |
| `resources.html` | Hand-edited list of outside links |
| `style/style.css` | jaeo.net's stylesheet, with the class-site additions at the bottom |
| `js/course.js` | Reads a repo's file list from GitHub and builds the folder sections |

## Adding a course

Copy `dp.html`, change `data-repo` on the `<main>` tag to the new repo, and add a tab to the nav on every page. If the file names follow a pattern, set `data-group` to a regex with one capture group (see the top of `js/course.js`).

## How the course pages read the repos

The folder list comes from the GitHub API, which allows 60 requests an hour per network without a login. Each visit uses two, and each browser reuses the answer for 15 minutes, so one classroom is fine. If it ever runs out, the page says so and links to the repo instead.

On the DP page, files are grouped by the topic code in their names (A1, B2, and so on), and the topic names and folder descriptions come from the repo's README. A file with `[HL ONLY]` in its name gets an HL badge. README files themselves are hidden.
