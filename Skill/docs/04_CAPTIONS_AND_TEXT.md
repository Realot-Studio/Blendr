# Captions and on-screen text

## Captions (timeline clips)
- `caption.add {text, start, end, preset}` times the words automatically. For exact timing pass `words: [{text, start, end, color, scale}]` in frames, matched to the voice.
- Presets: `shorts_bold`, `karaoke_box`, `clean_subtitle`, `one_word`.
- Style (`style` in `caption.add` or `caption.update`): font, size, weight, italic, uppercase, color, highlight, highlightBox, activeScale, stroke, strokeWidth, shadow, background, bgOpacity, x, y, width, height, align, lineSpacing, reveal (`all`, `build`, `single`), animation (`none`, `fade`, `pop`, `bounce`, `slide_up`, `slide_left`, `zoom`, `typewriter`, `shake`, `wave`), speed.
- `caption.set_word` changes one word's timing, colour or size. `caption.list` shows everything.

## Good captions
- 2 to 6 words per clip. One idea each.
- Word timing follows the voice exactly; check two or three frames against the audio.
- Keep them in the lower-middle area (y about 70 to 80) and never over a face or the key action.
- One font and one highlight colour for the whole video. Use size and colour only to stress the word that matters.

## Title cards
- `title.add` creates a card; `title.layout {id, x, y, width, height, fit}` reshapes it to any box (percent of the frame). `fit: "shrink"` keeps text inside, `fit: "fill"` grows it to the box.
