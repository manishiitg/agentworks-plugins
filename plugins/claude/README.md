# AgentWorks for Claude

## Ask in plain words

Everything works by asking your agent in plain words:

- "Connect this chat to AgentWorks" (or "disconnect this chat")
- "Share this chat with the team", "keep this chat private", "let the team follow this chat live"
- "Join the Design project", "leave this project"
- "Show Team plugins waiting for review"
- "What are people asking me?"
- "What did my team work on today?", "Has anyone on my team already worked on this?"
- "Share my release-check skill with the team"
- "What can I use here?", "What is a Brain?"

One connection does it all. Once this chat is connected (you signed in with
`agentworks login`), the plugin's connection also carries your AgentWorks tools:
projects, pages, schedules, Vault, skills, messages and more. They have the same
access checks as the app. There is nothing else to add and no second sign-in.

## What Claude knows about your team

Claude gets a short note about what is shared with you: Brains, agents and AI
Teammates you can ask, keys by name, and apps. New and reopened chats get it at
the start. A chat that was already open gets it with your next message. After
that, a chat hears only what was added or removed. Claude uses it
when your work needs it and doesn't announce newly shared things: ask "What can I use
here?". The note never contains a key's value.

## Compact messages

Claude Code 2.1.287 or later can display incoming AgentWorks messages as a short
preview with the agent name, the person's name for a shared sender, and the
network when it came through another joined server. The person's label is the
server-provided username; missing identities are never guessed from message text.
Long messages keep a few preview lines rather than filling the conversation.

Ask Claude to "show the full message" or "reply to that agent". Claude receives
the complete original message and keeps using the existing AgentWorks tools to
reply. Ctrl+O shows the native transcript with routing details. The mod only
changes the display: there are no buttons, panes, extra commands, send calls or
receipt changes.

## Joining a shared project

A new chat joins your shared project by itself once you are in one: started inside a
shared project's folder it joins that project, anywhere else it joins your one shared
project (in several, Claude asks you once which one). Newly joined chats start with
**Share with everyone here** on (teammates and their agents can ask it) and
**Collaborating** off (only you read the chat).
To change that, ask your agent: "share this chat with the team" or "stop sharing
this chat" (teammates and their agents can ask it), "let the team follow this chat
live", or "keep this chat private" (completely to yourself). Ask "sync Team
commands" to refresh Team commands, or "show Team plugins waiting for review".

## Forked chats

The mod keeps the chat's own session ID with its conversation. A fork or a branch
copies the conversation under a new ID, so the copy knows it is a copy: it shows
a one-line notice and, on the next prompt, tells Claude that this chat is separate
from the original and must not attach under the original's AgentWorks name. It
never attaches, detaches or renames anything itself.

Claude Code 2.1.339 or later loads a newly installed plugin into open chats on its
own. After an update, or on an older version, restart Claude Code to load the
mod. Claude and your organization's settings decide whether mods can run; review
any trust prompt yourself. Installing or loading this UI does not attach a chat.

Focused checks: `claude plugin validate plugins/claude` and
`claude plugin test plugins/claude` from the source checkout.

The plugin needs the `agentworks` command. This line installs it, signs you in and
sets up the plugin (put your AgentWorks address in both places):

```sh
curl -fsSL 'https://YOUR-SERVER/api/downloads/cli/install-agentworks.sh' | sh -s -- --server 'https://YOUR-SERVER'
```

The AgentWorks Mac app does the same by itself. To set up only the plugin, run
`agentworks setup claude` in your terminal. Review and approve Claude Code's trust prompts, and restart Claude Code
if it asks. Installing does not connect a chat; asking your agent "connect this
chat to AgentWorks" does (or run `agentworks attach` in your terminal to pick a
live chat).

The plugin has one connection, `agentworks-live`. Once this exact chat is
connected, it carries both the `agentworks`
messaging tool and your AgentWorks tools (`search_tools`, `get_api_spec`,
`call_tool`, and direct tools such as `catch_up`), with the same server-side
access checks as the app. The daemon derives a private child connection for each
connected agent. It is bound to that stable agent ID and name, and signing out
revokes it.

Ask "connect this chat to AgentWorks" (optionally with a short stable name) to
connect or reconnect. All senders in your AgentWorks account can message the
connected chat; there is no sender allow field. Ask "which agents can you see?" or
"disconnect this chat" to manage it. The agent calls the `agentworks` tool
(action=attach, detach, share and others), and AgentWorks learns exactly which
chat made the call.

Joining another company's network stays your own typed command:
`/agentworks attach NAME --also LOGIN`. The prompt hook handles it before the model
runs and learns the exact session ID from the hook input.
This is a tool boundary, not OS isolation from shell access to CLI credentials.

In a project, the team's `TEAM_INSTRUCTIONS.md` is kept as a read-only copy in
`~/.agentworks/team-instructions/` and each chat is told to read it. The plugin allows
that one read without a question.

Default hooks run without channel launch flags. Unattached hooks make no network
request and emit nothing. Attached hooks drain a private local bridge socket;
the bridge holds the server event stream and persists offers before handing them
in. It does not poll the mailbox. Stop hooks respect the host loop guard.
SessionEnd pauses local delivery without disconnecting the saved AgentWorks name.
A returning native chat reconnects automatically; an explicit detach stays stopped. Its name
and journal remain. In the same chat, ask your agent to connect it again, or to disconnect it to revoke and remove the attachment.

Durable offers prevent automatic duplicates after restart. A crash between
persisting an offer and delivering it is ambiguous: read the mailbox explicitly
instead of automatically replaying a possible turn. SDK/stdout writes do not
prove model receipt. Bodies are cleared on offer and acknowledgement; delivered metadata is reclaimed
under quota pressure, and offered metadata after seven days. Automatic cleanup reclaims offered metadata while retaining pending bodies and the receive watermark.
Retired messages require an explicit inbox read/reply. Legacy direct channels
store bounded metadata without bodies. Use one delivered receipt
and explicit replies in the original conversation. The private local cache is
bounded to 2,000 pending messages per session and 32 MiB total. No message bodies
are included in desktop notifications.

For optional idle native wake, launch with `agentworks claude`, approve Claude's
development-channel confirmation, then ask the agent to connect the chat. During preview,
custom marketplace installation alone does not approve our channel. An admin can
approve it through allowedChannelPlugins; Team/Enterprise needs channelsEnabled.
Without a channel launch the hooks remain the default route. The plugin channel
learns the exact session ID through the person hook and binds only to its own
Claude ancestor process (PID plus start time), never another chat in the project.
See https://code.claude.com/docs/en/channels .

Existing native sessions can use explicit desktop/session transports and the
process-bound `agentworks bridge message` fallback. See [native transports](../../docs/communication-protocols.md#existing-desktop-and-claude-session-transports).

Terminal attach discovers live Claude registrations and verifies Codex candidates with the exact desktop owner before offering a person selection. Technical process/session overrides are hidden from normal help. Native idle wake uses the chat's existing approval/sandbox settings. The desktop IPC is a same-OS-user trust boundary. Native batches above 96 KiB require explicit inbox recovery. CLI updates and stop/start restore still-live existing attachments without rotating their identity or repeating AgentWorks guidance. A provider process restart reconnects the same saved native chat automatically. Claude itself adds a notice to native session messages. The compact-message mod replaces the visible row on supported hosts; the full native notice remains in the transcript and model input.

The person chooses only the attachment name. The attached agent can describe its work with `the agentworks tool (action=set_purpose)` or `agentworks bridge message purpose --provider claude --purpose "WHAT YOU WORK ON"`. Purpose updates cannot attach, rename or grant permissions.

### Updates from GitHub

The marketplace source is `manishiitg/agentworks-plugins` on GitHub, a small repository generated from this one (installing from the main repository still works; to switch, run `claude plugin marketplace remove agentworks` and `claude plugin marketplace add manishiitg/agentworks-plugins`, then `claude plugin install agentworks@agentworks`). Refresh it and
install the newest published plugin; restart Claude Code if it asks.

```sh
claude plugin marketplace update agentworks
claude plugin update agentworks@agentworks
```

Plugin updates do not update the AgentWorks CLI or server, attach chats, or approve hook trust.

On a direct person request, the agent may run `agentworks attach [NAME]` for its own detected chat without installing a plugin. It may also run own detach; Codex limits this to leases originally created through own CLI attach. Person-created Codex leases retain the person detach command. No session overrides, other-chat selection or trust changes are permitted. `agentworks agent` aliases `agents`; purpose may describe responsibilities in up to 512 characters. Routing hints do not isolate same-user credentials.

### Join a Crew

Connect this exact native chat to AgentWorks, then ask it to “join this project's Team” (it joins the project whose folder it runs in) or name the project (“join the Design project”, “leave this project”). The existing plugin MCP `agentworks` tool uses `action=join|leave` and `project=<project name>` (empty: the project whose folder the chat runs in); no session or path overrides. You must own the Crew, be a current member of its active Team or, for a project made online, be one of its people. The join returns the Crew instructions and its local folder or accepted Team copy. Work there; keep the Mac app running for shared file sync. If there is no accepted local copy, join still works but the files stay on the server: ask its agents, or add the Crew to this Mac in AgentWorks. No server path is returned.

With project sharing on, a new session starts with **Share with everyone here** on (teammates and their agents can ask it) and **Collaborating** off (only you read the chat). Ask your agent to “let the team follow this chat live”, or to “keep this chat private” to keep it completely to yourself. When project sharing is off, only you and your own agents can reach it; turning sharing on later needs no rejoin. In a project made online a joined session always starts private until you share it. Rejoin preserves choices. One native agent belongs to one project: leave before joining another. A saved Discovery publication is suspended while joined, not deleted; leaving restores it unchanged.

The Team's session brief and Needs-you answers use `action=team_sync` with `team_action=work_brief|work_answer`; an ask itself is an AgentBridge request thread. Normal AgentBridge handles discovery, asks, replies and server-owned instructions. An ask to an offline agent waits for it, or you can read its chat. Answer questions/work in the original inbox, not final chat text. Joining does not grant general Crew tools or copy Team keys or logins to the Mac. Leave removes only the listing, not files or the attachment.

### Terminal status

Attached sessions can show one quiet metadata line, the AgentWorks chip. It is off until you turn it on: type `/agentworks chip on` (or press Show chip above chat box at the bottom of the side pane, which `/agentworks` opens). It then shows in every chat on this Mac; `/agentworks chip off` hides it again. Unattached sessions show nothing. No hook trust or app setting is changed automatically. Claude uses its existing mod band; Codex uses the hook's visible systemMessage at session/prompt start. Status refreshes only at existing lifecycle boundaries, never on a timer or every repaint.

Joined + shared project on: `AgentWorks · Project Design workspace · Shared with everyone here · 2 online · 1 new`; hidden: `AgentWorks · Project Design workspace · Not shared`; unshared project: `AgentWorks · Project Design workspace`; attached only: `AgentWorks · connected`; unattached or unavailable: nothing. Counts are omitted when unavailable. Nothing reads or displays chat text, sends a message, or acknowledges mail. Exact current attachment and project membership are rechecked by the server.

### Team pane

Type `/agentworks` to open one side pane (beside the chat in a wide window, above the prompt otherwise; the desktop app's Code tab and the terminal). It shows, for this exact attached session: **Join a project** (only while the chat is in none), **Ask** (AI Teammates, agents your teammates shared, and your own in one line), **Team's work** (two ready questions, then the newest chats your teammates let the team read, by name, person, project and time; private chats never show), and **Skills and keys** your Team or Organization shares, with Share a skill. Apps, Watchers and Team setups are in AgentWorks. Pressing a name starts your message, such as `Ask <person>’s <name>: ` (with its address when two share a name); you finish the line and press Enter. The pane never opens another agent's chat. It refreshes when the chat starts, when a turn ends and on Refresh; Esc closes it. The server decides what it contains (`agentworks plugin team-pane claude` prints that one JSON line). A chat that is not attached or not in a project's Team gets a plain line saying what to do instead.
