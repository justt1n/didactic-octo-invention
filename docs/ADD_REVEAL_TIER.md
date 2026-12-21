# Adding or editing reveal tiers — quick guide

Everything is done in the UI; no file to open. The UI is in Vietnamese, so its labels are quoted below with a translation.

Open the app at `http://127.0.0.1:8188/xianxia/`, pick **Cài đặt** (Settings) at the bottom left, and scroll to
**Bậc độ gợi cảm** (reveal tiers).

## Each tier is a box with 3 parts

| Part | Meaning |
|---|---|
| **Tên bậc** (tier name) | Text on the level button, for example "Kín đáo". |
| **Đến mức** (up to level) | The last level of this tier. The tier runs from just after the previous tier's last level to this number. The last tier also covers every higher level. |
| **Tag** | Words added to the prompt when this tier is picked, comma separated. |

The scale has 120 levels, 12 per tier. There are 6 tiers now, covering levels 1 to 72. Levels **73–120 are free**, room for
4 more tiers, with "Đến mức" 84, 96, 108 and 120.

## Add a tier

1. Click **Thêm bậc** (add tier). A new box appears at the end of the list with "Đến mức" filled in (for example 84).
2. Fill in the **tier name** and **tags**.
3. Click **Lưu** (save).

The change applies at once, to every browser using this machine. The new tier button shows up under **Tạo ảnh → Độ gợi cảm**
(Generate → reveal level).

## Edit or delete

- Edit the name, level or tags in the box, then click **Lưu**.
- Click the trash icon to delete a tier. At least 2 tiers must remain.
- **Bỏ thay đổi** (discard changes): undo unsaved edits.
- **Khôi phục mặc định** (restore defaults): drop every saved edit and go back to the app's 6 original tiers.

## When the save button is greyed out

The red line above the buttons says where the problem is, for example:
- `Bậc 6: chưa có tag.` (tier 6 has no tags)
- `Bậc 6: "đến mức" phải lớn hơn bậc trước (72).` (its last level must be above the previous tier's, 72)
- `Bậc 6: "đến mức" vượt thang (120).` (its last level is beyond the scale, 120)

Fix that and the button works again.

## Tips

- To make a tier more revealing, edit its **tags**. A higher level does not help: from level 80 up the weight is already at
  its 1.3 ceiling, which keeps colours from burning.
- Before saving, make a few test images with the same seed at the edited tier to compare.
- The block list (forbidden content) always applies at every tier and cannot be edited in the UI.
- Technical details: [REVEAL.md](REVEAL.md).

## Default values (negative, CFG, image size, …)

Also in **Cài đặt**, the **Giá trị mặc định** (default values) section changes the values a new form starts with:
- character, outfit, scene and negative prompts;
- reveal level, weight strength, image size;
- advanced settings (steps, CFG, hires, face fix);
- the hires, face fix and turbo switches.

1. Change the values you want. A box that differs from the app's default shows "Khác mặc định của app" (differs from the
   app default) under it.
2. Click **Lưu**. It applies to every browser. Boxes a user has already changed in their own form keep the user's value.
3. **Khôi phục mặc định** goes back to the app's original values.

Not editable here:
- model file names;
- the seed;
- the block list, which is always appended to the negative.

Values outside the allowed range (for example too many steps) are shown in red and cannot be saved.
