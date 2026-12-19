# Contributing to GeekBot

Thanks for helping make GeekBot better!

## Reporting bugs / requesting features
Open an issue using the templates. For bugs, include: what you did, what you
expected, what happened instead, and any error from the terminal (never post
your bot token or `.env` file!).

## Sending code
1. Fork the repo and create a branch.
2. Make your change. Keep it beginner-friendly and match the existing style.
3. Test with your own test bot: `npm install`, fill in `.env`, `npm start`.
   Check the website, dashboard, and the feature you touched.
4. Open a pull request explaining what changed and why.

## Ground rules
- No secrets in code or commits (tokens, client secrets).
- Keep dependencies minimal; the bot must install cleanly on Node 22+.
- New features should have an on/off toggle in the dashboard.
