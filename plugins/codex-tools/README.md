# AgentWorks for Codex

A connected Codex chat gets the same as a Claude Code chat, except the side pane: it knows what is shared with you
(Brains, agents, keys, apps and skills) from its start and hears about changes with your next message, and shared skills
are saved in `~/.agents/skills`, never over a skill of your own. Say it in plain words: "What can I use here?", "share a
key with my team", "what did my team work on today?", "run this online every morning at 9".

## Set it up

The AgentWorks Mac app sets up Codex by itself once you are signed in. Without the app, install the `agentworks`
command, then:

```sh
agentworks login
agentworks setup codex
```

Restart Codex and allow the AgentWorks hooks once: **Settings → Hooks** in the app, `/hooks` in the terminal. Setup never
allows them for you; until you do, setup says so. New chats then connect privately with your saved AgentWorks sign-in; there is no second sign-in.
Say "disconnect this chat" to stop one.

The hooks are six lines `agentworks plugin hook codex` in your own `~/.codex/hooks.json`; setup touches no other line there.
`agentworks setup codex --no-hooks` installs the tools without them. A separate Codex CLI or Node.js is not needed: setup
uses the command line inside the Codex app when there is one. A plugin you turned off in
Codex stays off, with its hooks. Remove the plugin in Codex and the hook lines go with the next chat.

The plugin alone, without this command, has no hooks: a chat then doesn't connect by itself.

## One connection

The plugin's own connection (`agentworks plugin mcp codex`) carries messages and your AgentWorks tools. Codex reads the
list of tools once, before it says which chat it is, so the list comes from your saved sign-in. Each call names its exact
chat and goes through the local helper to your server, which checks it like any other. If you sign in later, restart Codex
to see the tools. Tools that only read are marked as such, so Codex doesn't ask before it uses them.

An older setup added a separate server named `agentworks-server` with its own browser sign-in. Setup removes it.

## Messages

Hooks bring messages at the start of a chat, with your next message and at the end of a turn. A message also
starts an idle or closed chat by itself, on your Codex account: a saved chat in the Codex app, and a chat in a terminal
when your Codex has `codex queue --resume`. With an older AgentWorks or Codex, or on Windows, a chat in a terminal shows
it with your next message. A closed chat that stops at a permission question waits there until you open it. A message counts as delivered when the chat has it, not when the work is done. Undelivered messages stop waiting
after 24 hours; their history stays.

Your chat looks things up in AgentWorks without asking you first, and answers a colleague who asked it, as long as your
sharing lets them ask it. Codex still asks before a new message to someone, a file, showing a key and every change. If you
set AgentWorks to always ask in Codex, it always asks.

## Joining a project

Say "join this project's Team", or name the project. Its files are worked on in the returned local folder and sync while
the Mac app runs. One chat is in one project at a time.

## Updates

Codex updates the plugin when it starts; `agentworks setup codex` does it now. Codex doesn't ask about the hooks again,
except once when one is new or changed: the hook for look-ups and for answers to a colleague is, in this version. Until you
allow it, Codex asks each time and everything else works as before. The older plugin that brought its own hooks is replaced by setup, the Mac app or `agentworks update`.
The plugin doesn't update the `agentworks` command; `agentworks update` or the Mac app does.
