# PopQuiz for Roll20

Build quizzes on your computer, then run them in Roll20. Players open **PopQuiz — Live Quiz** in the Roll20 Journal and click **A**, **B**, **C**, or **D** in the native handout. Only the Game Master (GM) needs to set anything up.

[Requirements](#what-you-need) · [Install on your computer](#install-on-your-computer) · [Set up Roll20](#5-install-popquiz-in-your-roll20-game) · [Run a quiz](#6-run-your-first-quiz) · [Chrome extension](#optional-chrome-extension) · [Troubleshooting](#if-you-get-stuck)

## What you need

| You need | What it does |
| --- | --- |
| A Windows PC or Mac with internet access | Runs the PopQuiz dashboard. You also need a web browser for the dashboard and Roll20. |
| [Docker Desktop](https://docs.docker.com/get-docker/desktop/) | Starts the dashboard and its database together. The database remembers your quizzes and scores. |
| The PopQuiz project folder | Click **Code → Download ZIP** on GitHub and extract it. Open the folder containing `docker-compose.yml`. |
| A Roll20 game with Mod Scripts access | Lets the game run PopQuiz. The game creator needs a subscription that includes Mods, such as Pro or Elite, and you need GM access to run the quiz. [Roll20’s Mod Scripts guide](https://help.roll20.net/hc/en-us/articles/360037256714-Introduction-to-Mod-Scripts) |

You can follow the entire guide without an OpenAI key or a browser extension. You also don’t need to install Node.js, a database, or a code editor separately.

## Install on your computer

### 1. Install and open Docker Desktop

1. Download [Docker Desktop](https://docs.docker.com/get-docker/desktop/) for Windows or Mac. On a Mac, use **Apple menu → About This Mac** to see whether you have an Apple chip or an Intel processor.
2. Run the installer, follow the prompts, and restart your computer if asked. If Windows asks about WSL 2, follow the [Docker Desktop Windows installation guide](https://docs.docker.com/desktop/setup/install/windows-install/).
3. Open **Docker Desktop** from the Start menu on Windows or **Applications** on Mac. Wait for Docker to finish starting and leave it open.

### 2. Open a command window in the PopQuiz folder

Choose your computer below. Leave this window open. The next steps tell you exactly what to paste into it.

- **Windows:** Open the PopQuiz folder in File Explorer. Click the address bar at the top, type `powershell`, and press **Enter**.
- **Mac:** Open **Terminal** from **Applications → Utilities**. Type `cd` followed by a space. Drag the PopQuiz folder from Finder onto the Terminal window, then press **Return**.

To check the folder, type `dir` on Windows or `ls` on Mac and press **Enter** or **Return**. The list should include `docker-compose.yml`. If it doesn’t, open the folder that actually contains that file and repeat this step.

### 3. Create your local settings

Expand your operating system below, copy the command block into the command window, and press **Enter** or **Return**. It creates a file named `.env` and makes two random secrets. One protects the database. The other is a one-time **setup token** that the dashboard asks for when you create your first account. If `.env` already exists, the block keeps it and shows its existing setup token.

<details>
<summary>Windows PowerShell</summary>

```powershell
if (-not (Test-Path .env)) {
  $popQuizRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $popQuizBytes = New-Object byte[] 32
  $popQuizRng.GetBytes($popQuizBytes)
  $popQuizDbPassword = [BitConverter]::ToString($popQuizBytes).Replace('-', '').ToLowerInvariant()
  $popQuizRng.GetBytes($popQuizBytes)
  $popQuizSetupToken = [BitConverter]::ToString($popQuizBytes).Replace('-', '').ToLowerInvariant()
  $popQuizRng.Dispose()
  (Get-Content .env.example) -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$popQuizDbPassword" -replace '^SETUP_TOKEN=$', "SETUP_TOKEN=$popQuizSetupToken" | Set-Content -Encoding ascii .env
}
(Get-Content .env | Where-Object { $_ -like 'SETUP_TOKEN=*' }) -replace '^SETUP_TOKEN=', ''
```

</details>

<details>
<summary>Mac Terminal</summary>

```sh
if [ ! -f .env ]; then
  (
    umask 077
    popquiz_db_password=$(openssl rand -hex 32) &&
    popquiz_setup_token=$(openssl rand -hex 32) &&
    sed -e "s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$popquiz_db_password/" \
        -e "s/^SETUP_TOKEN=$/SETUP_TOKEN=$popquiz_setup_token/" .env.example > .env
  )
fi
sed -n 's/^SETUP_TOKEN=//p' .env
```

</details>

> [!IMPORTANT]
> Copy the long string printed by the command. That’s your private setup token. If nothing appears, check that you’re in the PopQuiz folder and that `.env` has values after both `SETUP_TOKEN=` and `POSTGRES_PASSWORD=`.

### 4. Start PopQuiz and make your account

1. Paste this command into the same window and press **Enter** or **Return**.

   ```sh
   docker compose up -d --build --wait
   ```

2. Wait for the command to finish. The first run downloads what PopQuiz needs and can take several minutes.
3. On the same computer, open [http://localhost:8080](http://localhost:8080) in your browser. **Localhost** means the website is running on your own computer.
4. On **Set up PopQuiz**, enter your email, choose a password of at least 14 characters, and paste the setup token from step 3. Click **Create administrator**. For future sign-ins, use your email and the password you chose.

## 5. Install PopQuiz in your Roll20 game

If PopQuiz is already installed, run `docker compose up -d --build --wait` from the updated project folder. Use the newly downloaded script to replace the contents of your existing Roll20 Mod script and save it. If you use the Chrome bridge, rebuild it using the extension steps below, click its reload button in `chrome://extensions`, and reload your Roll20 game tab.

1. In the PopQuiz dashboard, open **Roll20 Integration** and click **Download PopQuiz.js**.
2. Open the downloaded file **as text**. On Windows, right-click it and choose **Open with → Notepad**. On Mac, use **Open with → TextEdit**. Select everything in the file and copy it with **Ctrl+A**, then **Ctrl+C** on Windows, or **Command+A**, then **Command+C** on Mac.
3. In a separate browser tab, open your game’s details page on Roll20. Choose **Settings → Mod Scripts → New Script**. [Roll20’s script installation instructions](https://help.roll20.net/hc/en-us/articles/360037256714-Introduction-to-Mod-Scripts)
4. Name the script `PopQuiz.js`, paste the copied text into the large editor, and click the save button. Keep this script in each Roll20 game where you want to run PopQuiz.
5. Launch the game as GM. Open **Text Chat**, type `!quiz menu`, and press **Enter**. A private **PopQuiz GM controls** panel should appear in chat. The script creates **PopQuiz — Live Quiz** in the Journal. If it is missing, send `!quiz handout setup` as GM.

## 6. Run your first quiz

1. In the dashboard, open **Quizzes → New quiz**. Enter a quiz title and click **Add question**.
2. Write a question and fill in all four answers. For a quick test, use “How many sides does a d20 have?” with **A = 20**, **B = 12**, **C = 10**, and **D = 8**. Choose **A** under **Correct answer**.
3. Click **Save and publish**, then **Back to quizzes**. On your quiz, click **Roll20 import → Copy commands**.
4. Go to Roll20 Text Chat as GM and send the copied commands in order. **For the first run, copy and send one line at a time** from the import box. Send the line containing `import commit` last. Wait for the **IMPORTED** message.
5. Type `!quiz list` in Roll20 chat and click your quiz’s title. Open **PopQuiz — Live Quiz** from the **Journal** and click **Show to Players**, or ask players to open it from their own Journals. Players click their answer in the handout and receive a private confirmation.
6. Use **Reveal** to show the answer, **Next** to move on, or **Stop** to finish and show the final rankings. Send `!quiz menu` again any time you need the controls. If a handout shows an older question, close it and reopen it from the Journal.

Want to try a ready-made quiz? Run `docker compose exec api npm run seed` in your command window. Reload the dashboard, choose **The Arcane Archives (demo)** from the campaign menu, and start at step 3 with any of its published quizzes.

## 7. Save the results on your computer

1. After the quiz ends, type `!quiz export` in Roll20 chat as GM.
2. Copy every line starting with `POPQUIZ1 RESULT`. Include the long string after each line’s numbers.
3. Open the same campaign in the dashboard and go to **Session History**. Paste the lines into **Result transfer** and click **Import results**.
4. Click **View results** to see the rankings or download the scores.

## Optional Chrome extension

The extension connects your PopQuiz dashboard to your Roll20 game through the GM's Chrome tab. With the connection working, you can start a published quiz from **Live Sessions** and sync scores back to the dashboard. Only the GM installs it. First finish steps 1–5 above so PopQuiz is running and `!quiz menu` works in your game.

<details>
<summary>Show Chrome installation and connection steps</summary>

### A. Get the extension folder

In your PopQuiz project folder, open **apps → browser-extension → dist**. If it contains `manifest.json`, go straight to step B. If the **dist** folder is missing, follow these steps to create it.

1. Install a supported version of [Node.js](https://nodejs.org/en/download) (22.18 or newer). It includes **npm**, which downloads the files needed to build the extension.
2. Close and reopen PowerShell or Terminal in the PopQuiz project folder using step 2 above. Run these commands one at a time.

   **Windows PowerShell**

   ```powershell
   npm.cmd ci
   node apps/browser-extension/build.mjs
   ```

   **Mac Terminal**

   ```sh
   npm ci
   node apps/browser-extension/build.mjs
   ```

3. Open **apps → browser-extension → dist** again and check for `manifest.json`.

### B. Add PopQuiz to Chrome

1. Open Google Chrome. Type `chrome://extensions` in the address bar and press **Enter**.
2. Turn on **Developer mode** at the top right.
3. Click **Load unpacked** and select the **dist** folder from step A. Chrome should display an extension named **PopQuiz for Roll20**.
4. Click the puzzle-piece icon next to Chrome's address bar. You can pin **PopQuiz for Roll20** there to make it easier to open. [Chrome's guide to loading and pinning a local extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

### C. Connect your Roll20 game

1. In Chrome, launch your Roll20 game as GM. Look for its game number in the address bar. For example, if the URL ends in `?campaignid=12345678`, the game ID is `12345678`.
2. In another tab, open [your PopQuiz dashboard](http://localhost:8080). Select the campaign where you want the quizzes and scores to appear, then open **Roll20 Integration**.
3. Paste just the game number into **Roll20 game ID** and click **Issue integration token**. Click **Copy token**. This token is a private password for the extension and is shown only once.
4. Open **PopQuiz for Roll20** from Chrome's puzzle-piece menu. In **PopQuiz server URL**, enter `http://localhost:8080` or the address you actually use for the dashboard. Paste the copied value into **Integration token**, check **Enable chat synchronization**, and click **Save connection**. Allow access to your PopQuiz server address when Chrome asks.
5. Return to the Roll20 game and reload the tab. Open **Text Chat** and leave the chat input empty so the extension can send quiz commands. Keep the Roll20 tab open while using the bridge.

### D. Check that it works

Open the extension popup and look for **Connected · Roll20 chat synchronized**. In the PopQuiz dashboard, go to **Live Sessions**, look for **Bridge online**, select a published quiz, and click **Start quiz**. The first question is written to the handout. The extension attempts to click Roll20’s **Show to Players** button. Confirm in Roll20 if prompted.

If it stays offline, check that Docker Desktop and PopQuiz are running, the game number and server address are correct, and `!quiz menu` still works when sent by you as GM. If you lost or exposed the integration token, revoke it in **Roll20 Integration**, issue a new one, and save it in the extension.

The extension was tested against a simulated Roll20 chat. Automatic chat synchronization still needs verification in a live Roll20 game. If the extension cannot open the handout, open it from the Journal and click **Show to Players** yourself. Players can reopen it from the Journal at any time. You can still [send quiz commands manually](#6-run-your-first-quiz) and [import scores afterward](#7-save-the-results-on-your-computer).

</details>

## Stop and reopen PopQuiz

When you’re done, run `docker compose stop` from the PopQuiz folder. This stops the local dashboard and keeps your data. Next time, open Docker Desktop and run `docker compose up -d --wait` from that folder, then revisit [the dashboard](http://localhost:8080). Once a quiz has been imported, it can run inside Roll20 while the local dashboard is stopped.

## If you get stuck

| What you see | What to try |
| --- | --- |
| “Cannot connect to the Docker daemon” | Open Docker Desktop, wait for it to finish starting, then try the command again. |
| “No configuration file provided” | Open the command window in the folder containing `docker-compose.yml`. |
| The dashboard page won’t open | Wait for the startup command to finish. Run `docker compose ps` in the same folder to see whether the services are running. |
| There is no **Mod Scripts** option in Roll20 | Open the game’s details page and check the game creator’s subscription and your access to the game. |
| `!quiz menu` does nothing | Confirm that you joined as GM and saved the full script. If Roll20 chat is set to “talk to myself,” enter `/talktomyself off` and try again. |
| The handout shows an older question | Close and reopen it from the Journal. As GM, send `!quiz handout refresh` to rewrite the current content, then use **Show to Players** if needed. |
| Answer buttons in the handout do not work | As GM, send `!quiz mode hybrid` to add answer buttons in chat or `!quiz mode chat` to use chat only. Send `!quiz mode handout` to go back to handout mode. |
| Import reports missing chunks or a checksum error | Copy a fresh command list from the dashboard. Send each line intact, in order, and send the commit line last. |

## Optional features and reference

- **AI Quiz Generator** uses an optional OpenAI API key. See the [technical guide](docs/technical-guide.md#configuration) for configuration. Reference files can be plain text or Markdown.
- For all chat commands, see the [Roll20 Mod reference](roll20/README.md). For backups, development, and shared hosting, see the [technical guide](docs/technical-guide.md).
