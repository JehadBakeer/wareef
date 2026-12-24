# Quality (Auto / 480 / 720 / 1080 / Max)

The choice is on the loading page and in the settings (ui.js), kept in `localStorage 'site-res'`; `SiteNet` in touch.js decides the level. All copies were made from the full files, nothing was rendered.

| | 480 | 720 | 1080 |
|---|---|---|---|
| Room 360s, computer | `shots/2048/` (2048 x 1024) | `shots/phone/` (4096 x 2048) | `shots/` (8192 x 4096) |
| Room 360s, phone | `shots/2048/` | `shots/phone/` | `shots/phone/` |
| Room view drawn at | 1280 x 720 | 1280 x 720 | 1920 x 1080 |
| Films, computer | `flights/phone/` | `flights/720/` | `flights/` |
| Upright phone films of the drop and the ground floor | `flights/phone/480/` | `flights/phone/light/` | `flights/phone/` |
| Turning house: file | `splat/orbit-light.sog` | `splat/orbit-light.sog` | `splat/orbit.sog` |
| Turning house: pixels at most | 854 x 480 | 1280 x 720 | 1920 x 1080 (phone 3 million) |
| Phone films held sideways, floor switches on phones | `flights/phone/` | `flights/phone/` | `flights/720/` |
| Room images (الصور), floor plans, the upright phone's house picture | `480/` | `720/` | the original |
| Room photos on the plan, loading page pictures | `480/` | the original | the original |
| House picture under the turning house | `ui/house-phone.jpg` | `ui/720/house.jpg` | `ui/house.jpg` (phones the 720 one) |

One size only: the upright phone films of the first floor and the roof (`flights/phone/*-slow-tall.mp4`, 540 x 960; a sharper one needs a new render), the first picture of the loading page (asked for before the quality is known), and the plan's fog (not shown now).

**Opening a room.** Whatever the quality, a room not yet ready opens in a small copy and is made sharp in place: `shots/2048/`, or on a slower line the first look `shots/1024/` (about 70 KB; the ground floor's are fetched before the house, the others after it).

**Max** is on computers only: the 1080 files, with the room view drawn at 2880 x 1620, about all the detail an 8192 picture holds through a stop's lens. The films and the turning house are as at 1080. Auto takes it by itself when the window is over 1200 real pixels tall (or as wide in 16:9) and the line is fast, and goes back to 1080 if turning is slow.

**Auto** follows the measured line: 480 under 2.5 Mbit/s, 720 under 7, 1080 over 11 (between, it stays as it is). It only picks what comes *first*: a room's sharp picture follows quietly, and so does the house's full copy once the line proves fast. The drawn size is lowered only when the device is slow, never for the line. A level chosen by hand is shown as chosen. If 1080 has already been downloaded, choosing a lower level keeps the house's file and draws it with fewer pixels.

**A replaced picture or film needs its copies replaced too.** From the repository's root:

    # a 360: FLOOR/NAME.jpg is 8192 x 4096
    convert shots/FLOOR/NAME.jpg -filter Lanczos -resize 4096x2048 -quality 90 shots/phone/FLOOR/NAME.jpg
    convert shots/FLOOR/NAME.jpg -filter Lanczos -resize 2048x1024 -quality 84 shots/2048/FLOOR/NAME.jpg
    convert shots/FLOOR/NAME.jpg -filter Lanczos -resize 1024x512 -quality 78 shots/1024/FLOOR/NAME.jpg
    # a still picture (rooms' images, photos, plans, loading page, house)
    python3 docs/make-copies.py pictures/FLOOR/NAME.jpg
    # a film: every frame kept (the site counts them)
    ffmpeg -i flights/NAME.mp4 -an -vf scale=1280:720:flags=lanczos -c:v libx264 -preset slow -crf 25 -g 30 -pix_fmt yuv420p -fps_mode passthrough -movflags +faststart flights/720/NAME.mp4
