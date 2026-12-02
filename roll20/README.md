# PopQuiz Roll20 Mod

Paste `PopQuiz.js` into a new Mod script and save it. The creator's Roll20 game must have access to Mod Scripts. Open the tabletop as GM and use Text Chat. The script runs entirely inside the documented sandbox and persists in Roll20 `state`. [Roll20 Mod chat reference](https://help.roll20.net/hc/en-us/articles/360037256754-Mod-Scripts-Chat) · [Roll20 state and sandbox restarts](https://help.roll20.net/hc/en-us/articles/360037772773-Mod-Scripts-Advanced-Use-Guide)

| Command | Behavior |
| --- | --- |
| `!quiz help` | Private help. |
| `!quiz menu` | GM control buttons. |
| `!quiz import` | Show transfer instructions. Send the dashboard's versioned import commands to load a quiz. |
| `!quiz list` | List imported quizzes with launch and delete buttons. |
| `!quiz start <quizId>` | Launch an imported version. |
| `!quiz next` | Reveal an open question and advance, or finish at the final question. |
| `!quiz answer <sessionId> <questionId> <A\|B\|C\|D>` | Submit one answer. Players normally use the card buttons. |
| `!quiz reveal` | Close submissions and reveal the answer. |
| `!quiz skip` | Advance without scoring the current question. |
| `!quiz pause`, `!quiz resume` | Freeze and restore the active countdown. |
| `!quiz scores`, `!quiz status` | View private GM scoreboard or session status. |
| `!quiz stop` | End the session and show the final rankings. |
| `!quiz reset` | End and clear the current session while keeping its completed result. |
| `!quiz export [sessionId]` | Whisper encoded completed results, defaulting to the latest. |
| `!quiz delete <quizId>` | Remove the imported version from the local library. |

If the sandbox restarts, saving the script or waiting for the game to recover re-arms a persisted deadline. A question with an elapsed deadline is closed during recovery. The Mod uses Roll20's chat event player ID for attribution. Player-submitted extra arguments are never used as identity.

For bridge setup, refer to the [project README](../README.md) and [protocol reference](../docs/protocol.md).
