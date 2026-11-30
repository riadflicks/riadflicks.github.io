# @riadflicks portfolio

`index.html` is your website. `studio.html` is where you add, star, edit and delete photos.

## One-time setup (about 10 minutes)

1. Make a free account at github.com. Your username becomes part of your web address, so `riadflicks` is ideal if it is free.
2. Create a new repository named `USERNAME.github.io` (your real username). Choose **Public**.
3. On the empty repository page, click **uploading an existing file**. Unzip this download, open the folder, select everything inside it, and drag it in. Click **Commit changes**.
4. Go to **Settings > Pages**. Under "Build and deployment", choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then Save.
5. After a few minutes your site is live at `https://USERNAME.github.io`.

## Make your Studio key

1. On GitHub: your picture > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
2. Name it `Studio` and pick an expiration date.
3. Under "Repository access" choose **Only select repositories** and pick your site's repository.
4. Under "Permissions", add **Contents** and set it to **Read and write**.
5. Generate, then copy the key. Treat it like a password and never post it.
6. Open `https://USERNAME.github.io/studio.html`, paste it, and click **Connect**.

When the key expires, make a new one, click Disconnect in Studio, and connect again.

## After every shoot

1. Open Studio (bookmark it). It works on your computer and your phone. **Upload** is for adding photos; **Your photos** is for starring, editing and deleting, with filters for sport, game date, graphics and highlights. **Your videos** works the same way, and the speaker icon on a video mutes its sound.
2. Choose the sport, then add all the photos at once. Studio uses the day your camera recorded, and only asks for a date for photos that have none, where you can reuse a date from the rest of the batch. If you add a photo that is already there, Studio asks whether to replace the old copy or add it again (added copies are labelled Duplicate). Export Photoshop work as JPEG or PNG first.
Videos: add MP4 (H.264) files. Ones over 50 MB are shrunk to 1080p in the browser, which takes at least as long as the clip (keep the tab in front). For the best quality export 1080p at about 10,000 kb/s yourself; they get their own Videos section. GitHub allows about 1 GB for the whole site, so keep clips short.
3. Tap a star on your favorites. The slideshow at the top uses only starred photos: the newest one from each sport (with three sports or fewer, Football and Basketball get a second one, up to 5). For a Photoshop edit, tap the layers icon next to the star.
4. To change several at once, tap the photos (or "Select all", which only picks what the filters are showing), then Star, Edit or Delete.
5. Click **Publish**. The site updates in a minute or two.

## Later: prom, senior photos, concerts, landscapes

In Studio, open **Photography types and contact info**, add the type, and upload to it.
Tabs appear on the site once two or more types have photos.

## Good to know

- Add your full-resolution JPEG or PNG exports. The original is kept without recompression (only location and camera details are removed) and shows in the full-screen viewer, so visitors can save it.
- RAW files do not work. Export them first.
- Everything in a public repository can be seen by anyone, including deleted photos in its history.
- GitHub Pages allows a site of about 1 GB. Full-resolution files fill that quickly: at 10 MB each, that is roughly 80 photos.
- With very large batches GitHub may ask for a pause. Studio waits and carries on, so keep the page open.
