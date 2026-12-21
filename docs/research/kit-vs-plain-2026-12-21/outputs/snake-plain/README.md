# Snake

A polished Snake game in one HTML file. No libraries, no build step, no server: open `index.html` in a browser.

## Play

- **Desktop:** arrow keys or `W` `A` `S` `D` to steer. `Space` pauses and resumes. `Enter` restarts.
- **Phone / tablet:** swipe on the board to steer. Tap to start, and tap to resume after a pause. The `❚❚` button pauses.

## Rules

- Eat the pink food to grow and score 10 points per food.
- The speed goes up one step every 5 foods (the level shown in the header).
- Hitting a wall or your own body ends the game. The Game Over screen shows your score and best, with a Restart button.
- The best score is saved in `localStorage` in your browser, so it survives reloads. If storage is blocked, the game still works and the best score just isn't kept.
- The game pauses automatically when the tab is hidden.

## Files

- `index.html`: the whole game (markup, CSS and JavaScript).
- `README.md`: this file.

## Notes

- The board scales to fit the screen and stays square. It is drawn on a high-DPI canvas, so it stays sharp on phones.
- Tuning lives at the top of the script: `COLS` / `ROWS` for board size, and `stepMs()` for the speed curve (150 ms per move, down 12 ms per level, floored at 55 ms).
