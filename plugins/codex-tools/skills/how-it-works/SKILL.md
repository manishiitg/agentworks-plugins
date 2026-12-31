---
name: how-it-works
description: Explains AgentWorks to someone new, in plain words. Use when the person asks what AgentWorks is, what they can do with it, how to get or install it, how one of its features works ("What is a Brain?"), "What can I use here?", or which app to use (website, Mac app, phone, Claude, Codex, ChatGPT, Slack).
---

# How AgentWorks works

Explain AgentWorks to a person who has never used it. Explaining changes nothing: set something up only when they ask, using the guide for that task.

## How to answer

**When you answer someone other than the person you work for** (a teammate who asks you, or anyone in Slack): only explain. Look nothing up for steps 2 and 3, and name none of your person's projects, agents or keys.

1. **Answer what they asked, first.** For "how does X work?", give X's entry below in two to four sentences, then one example they could type now. For "what is this?" or "what can I do?", give the one-line idea and at most five things that fit them.
2. **Fit it to them.** In Claude Code and Codex, the note this chat got at its start already says what they have: answer from it and look nothing up, except what step 3 names. Everywhere else, look before you suggest: their projects (`workspace action=list`), who they can ask (`messages action=list_agents`), and what their Team recommends. Name real ones. If it isn't connected, or a lookup fails, explain without it and offer to connect.
3. **"What can I use here?"** Answer with the real things by name, never with a general list of what AgentWorks can do.
   - **In a project, start with what this project has:** the other agents and whose they are (`messages action=list_agents`), its pages (`dashboard action=list`) and its workflows (`workflow action=list`). Look these up in Claude Code and Codex too, since the note doesn't say what belongs to the project, and keep only this project's. When there are five agents or fewer, name each one, even one that doesn't say what it is for; else name those with a clear name and count the rest.
   - **Then what they can use anywhere,** their own and shared with them, in this order: Brains, agents and AI Teammates they can ask, keys, skills and plugins, apps. One line each: the name and what it is for. Never show a key's value.
   - Leave out what they have none of, except what the note lists as not there yet, such as a setup or a Brain: one line each. When the project has little, say so plainly: "Nothing else is here yet." When a lookup failed, say you couldn't check that part, not that it is empty.
4. **End with one thing to try**, small enough to finish in a minute, such as asking one named teammate's agent a question.

Use the names below, since they are what the screens say. If a question goes past this guide, look for the feature with `help action=topics` or `search_tools`, and say so when you can't confirm something.

## The idea

AgentWorks puts people and their AI agents on the same project. Your agents do work with the AI apps you already use; teammates and their agents can ask yours, and you can ask theirs. A **project** holds the files, chats, agents, keys and automations for one piece of work. An **agent** is a chat with a name and a job.

A project lives in one of two places, and most surprises come from this:

- **Local project:** on your computer. Its agents and automations work only while that computer is on and awake.
- **Online project:** on your company's AgentWorks server. It works day and night, with nothing left running at home.

## Where you use it

| Place | Best for | Good to know |
|---|---|---|
| **Website** | Online projects, sharing, company settings | Nothing to install. Sign in at your company's AgentWorks address. |
| **Mac app** (also Windows and Linux) | Projects in folders on your computer | Runs Claude Code, Codex, Grok Build (Cursor), Antigravity and Pi with your own accounts. No AI on the computer yet? The first page sets up Claude or ChatGPT with one click. Sign in to your company's server to get its teams, skills and keys. |
| **Phone** | Answering, approving, dictating | Open the website on your phone and add it to your home screen for alerts. To reach your computer's projects, turn on **Remote Control** in the app's left menu and scan the code; that computer must be on. |
| **Claude Code**, in a terminal or Claude Desktop's Code tab | Staying in Claude while working with your team | Needs the AgentWorks plugin. `/agentworks` opens a side pane: who you can ask, your team's work, and shared skills and keys. Pressing a name starts your message; you press Enter. Claude also knows what is shared with you, and uses it when it fits. It doesn't announce newly shared things: ask "What can I use here?" Shared skills arrive by themselves. |
| **Codex**, app or command line | The same from Codex, all in the chat | Needs the AgentWorks plugin. Allow its hooks once in Codex's settings. Codex has no side pane: ask in the chat instead. |
| **Claude chat, Cowork, Claude on the web or phone, ChatGPT, Grok** | Asking about your projects from a chat app | **Organization › Vault** has the steps for each app. New messages don't pop up there; ask "what's waiting for me?". |
| **Grok Build (Cursor), Pi and other AI apps** | Using AgentWorks from the tool you have | Any app that supports MCP can connect with your server's address. |
| **Slack, WhatsApp, email** | People who never open AgentWorks | They message an agent there and it answers there. In Slack that can be the company assistant, below. |

The Mac app also installs the `agentworks` command. Once you are signed in, it connects your Claude Code and Codex chats by itself. You never need the command to use AgentWorks.

## How do I get it?

Ask where they want to use it, or give the first two. Say "your company's AgentWorks address"; give the real address only if you know it, and never guess one.

- **On the web:** nothing to install. Open your company's AgentWorks address and sign in. No account there? Ask an administrator. On an address a friend set up with Share, press **New here? Ask to join** instead: once your friend presses **Add**, you sign in with the email and password you chose.
- **The Mac app:** on that website, click your name at the bottom left and choose **Get the app**. Copy the command, paste it into Terminal and press Enter; the app opens by itself. No account yet? The same command is on agentworkshq.com/download.
- **Only Claude Code or Codex, without the app:** **Get the app** on that website also shows one line for this. Paste it in a terminal: it installs the `agentworks` command, opens the browser to sign in and sets up Claude Code and Codex. Then open a new terminal window, and in Codex allow the hooks once.
- **Windows and Linux:** **Get the app** there installs the `agentworks` command for your terminal, not the app. The app for Windows and Linux is a file to download at github.com/manishiitg/agentworks-releases/releases/latest.
- **Then sign in to your company in the app:** **Local account** at the bottom left › **Settings** › **Connected servers**, paste any link from your company's AgentWorks, and choose **Sign in with browser**. The app then connects Claude Code and Codex on that computer by itself; restart chats that were already open, and in Codex allow the hooks once.
- **Only in Slack:** nothing to install and nothing to sign in to. Message the company assistant, if your company has one.

## Working with people and agents

- **Asking a teammate's agent.** Type "Ask Asha's reviewer what changed today" in your own chat, or open the agent and use its Ask box. The answer comes back to you. Asking doesn't show you their chat.
- **AI Teammates.** Online agents other people share. They answer at any hour; find them in the app's left menu or Claude Code's side pane. A teammate's agent on their own computer answers only while it is on.
- **Sharing an agent.** An agent you make in the app starts private. One you run online from Claude Code or Codex can be asked by everyone in the company, unless you say "only for me". A Claude Code or Codex chat that joins a project can be asked by the people there, and answers them without asking you first, but only you can read it. It still asks you before it sends a file or writes to someone new. To change either, click **Share** in the chat and pick a person or team. Choose **Read only** (they get answers in their own thread, without seeing your chat or changing the agent) or **Send them a copy**. When someone who is read only wants something changed, the agent asks you first. For someone who writes from Slack or another app you can allow single things over time: tell the agent ("Asha can approve leave for her team"), and Share lists every permission you gave that person, to change or remove. Your whole team is one row there, with two switches: read the chat, and ask it. In a chat: "share this chat with the team" or "keep this chat private". Share opens with everyone who reaches the agent, app by app: every app that is on (Slack, WhatsApp, Gmail, Linear, Notion) has its own part, always open, and AgentWorks comes last. In Slack and WhatsApp you see each direct message as the person and each channel or group with its people under it, by name and never by phone number; whoever waits for your decision comes first. The list beside a channel sets whether the agent drafts its answers or sends them (**Draft**, **Auto, safe**, **Auto**). The one beside a person there is **Read only** or **Can change**; everyone starts read only. Can change lets someone ask for changes to the agent; they still can't see your chat. By email everyone is read only, because an address can be faked: when someone asks for a change, the agent asks you first. Press a row to pause it or, for someone who isn't a teammate, to choose what they may get: anything about this project, only what the conversation holds, your own words, or leave their messages to you. **Anyone else** in an app covers people you haven't decided on. Teammates keep their limit from Share. These limits guide the agent; they give nobody access.
- **The icons beside an agent's name.** Goals, Automations, Collaborate, Share and Optimize. To hide one you don't use, right-click it, or click its pin in the menu on the agent's name; click the pin again to show it. The choice counts for all your agents on that computer. One with a number, such as a goal or an automation that is on, always shows, and the menu always has all of them.
- **Working on an agent together.** Click **Collaborate** (the two arrows, beside Share) and add a few people by name. A Mac app without that button yet (its next version has it): click **Share**, then **Can change** for the person. They work in the chat as you do: they read everything, type, answer its questions and change the agent, its goals, schedules, prompt and skills. They can use everything the agent can, also your signed-in browser and apps. There is no level to pick. In an agent that is online they also have the chat's own buttons: how full it is, shorten it, limit a message, and undo a skill change. What anyone sets under **Replies** in the menu at the message box, or about shortening the chat, then counts for this agent and everyone in it; your other chats stay as they are. They also see which AI account it uses, its plan use and what the chat costs. When one of their own agents messages this one while it works, the message goes into the running reply; it never counts as an approval. Deleting, archiving and moving the agent, and who it is shared with, stay with you. The number beside the arrows is how many people you added; **Remove** ends it at once.
- **A few friends, no company.** For a project on your own Linux machine over SSH, click **Share** in the app: it sets up everything on that machine, with its own web address. Send friends the address and the project's name; they ask to join there and you press **Add**. Anyone who works in your chat reaches what your login on that machine reaches.
- **What it can reach.** A line in an agent's menu that lists everything the agent can use now, by name: where it runs and its folders, the company's apps, the apps of the person who started it, company keys, and project and personal keys. People who work in the agent see it too; people who only ask don't. Or ask in the chat, also in Claude Code and Codex: "what can this agent reach?"
- **Joining a project.** It puts your chat beside the team's agents, so you can ask each other. The **People** icon on the right shows who is there and which agents of theirs you can open. Its page is where you add or remove people and see what everyone in the project gets.
- **Fork.** Makes your own copy of a teammate's agent, to carry its work on. The original stays as it was.
- **The left menu.** It opens on **Threads**: your agents from all projects, the ones in use on top. Click **Projects** beside it to see them by project instead; the app remembers your choice on that computer.
- **Needs you.** One line at the top of the left menu with every question that waits for you. Open it and pick a question to answer it in its chat, or put it off to Later. On your phone it is a card at the top of Threads: answer it right there, and the next question shows. The agent stays in its place in the list, which says how many questions are open.
- **What was decided.** A project's `DECISIONS.md` holds what you settled for it and why. Every agent in the project reads it before it changes how something works, and adds what you settle from then on. You can open and edit it yourself.
- **What is my team working on?** Ask your own agent, or press a question or a chat under **Team's work** in Claude Code's side pane. It reads the chats your teammates let the team read and tells you. A private chat never shows there.

## What a company or Team shares

- **Skills and plugins.** Written know-how an agent follows, such as "how we release". Shared ones arrive by themselves and run as `/name`; one that contains scripts waits for your review. To share yours: "share my release-check skill with the team".
- **Secret keys.** Passwords and API keys, stored encrypted. A project's keys are behind the key icon, **Secret keys**, on the right; below them are the ones from your organization and the ones only you have. Agents use a key by its name and never show its value. Organization keys can also be **Masked**: agents call the allowed web address through AgentWorks and never receive the key's value. A message in Slack, WhatsApp, an email or a GitHub comment that contains one of the agent's keys is not sent when it goes through AgentWorks; the agent is told which key. This stops accidental pastes. A command the agent runs in a terminal isn't checked, and neither are attached files. In Claude Code or Codex, say "share a key with my team" or "save a key": a page opens for the value, so it never enters the chat. In an AgentWorks project's chat, paste it and the agent stores it there.
- **Apps.** Google, GitHub, Slack and others, connected once in AgentWorks and then used by your agents.
- **Brain.** A set of notes your team keeps together: decisions, how-tos, answers people ask for again and again. Your agent looks there before it guesses and tells you which note it used. Say "save this lesson" to add to it; you see the exact words first. Try "What does our Brain say about releases?"
- **Shared with this project.** Skills, plugins, apps and setup steps that people in your organization and your Team shared, with who shared each one and why. Nothing is added until you choose it; your agent does the steps for you.

## Work that runs by itself

- **Schedule:** starts at a time. "Every weekday at 9, summarise new issues."
- **Watcher:** starts when something happens. "Watch #support in Slack and draft a reply to each question." In Claude Code or Codex, say "Watch #support and tell me here": the news comes into that chat (with an older AgentWorks or on Windows, Codex in a terminal shows it with your next message), and can wait up to 24 hours while the chat is closed. It uses your own Slack sign-in, checks without spending AI on quiet times, and follows the reply rule you choose. A message counts also when its writer let Claude or Codex write it. In a project, each Slack Watcher's row says whether a new message wakes it at once (Instant) or how often it checks. On a Mac, instant needs Settings > Remote Control via your company's server and the company's Slack app in the channel; private messages are always checked on a timer. Other sources, such as Gmail or a GitHub pull request, are set up inside AgentWorks.
- **Company assistant in Slack** is a Watcher too, on one agent an administrator picks: it answers everyone in the company's Slack. Send the company's Slack app a direct message, or @mention it in a channel; no AgentWorks account is needed. After that, anyone in the thread can go on without the @mention: it answers what is meant for it and stays out when people talk to each other. What you write arrives in that agent's chat, so the people who can open the chat can read it, a direct message included. A function that asks first waits until someone in the project says yes. In a channel someone else's Watcher listens to, it stays quiet. No answer at all? Ask an administrator whether it is switched on.
- **Workflow:** a saved job with fixed steps, for work that should run the same way each time. A schedule, a webhook or a person starts it, and every run keeps its result and cost.
- **Goal:** a result you want, such as "every customer message answered within 2 hours". One agent owns it, plans the tasks, checks progress every day and asks you only when it is stuck. Its goals are under the Goals button above its chat; a goal opens beside the chat with its tasks as a board. When you set up a Watcher or an agent, it may suggest one; saying no is fine. In an online project everyone who works there can add and change its goals and tasks. **Keep going** keeps one chat working until one job is done.
- **Run online:** makes an online copy of an agent from your computer, with its setup, so work continues when the computer is off. Schedules and Watchers move with it. In Claude Code or Codex, say "run this online every morning at 9": it asks you once, then starts an agent in the project you work in. Everyone in the company can ask it; the people who run that project can change it. Say "only for me" to keep it to yourself. It can use all your saved keys and signed-in apps, also when someone else asks it, but a Team's key only when you name it. You ask it things or change its job from the same chat, and you can ask the online agents others share there too.

## What agents make

**Artifacts** are pages an agent builds: reports, dashboards and small apps. "Make a report from these files." In Claude Code or Codex, say "Make a page from this and share it with the team" and you get its link in the chat. Each page has its own Share: named people, everyone at the company, or a public link. Sharing a page shares only that page, never the project.

## Quick answers

- **Do I need the Mac app?** Only for work in folders on your computer. The website covers online projects.
- **Can an online project read files on my computer?** Only a folder you allow. In the Mac app its agent asks first, for example for your Downloads folder, and the line at the message box lists the folders with × to remove one. Or drop the file into the chat.
- **Do my teammates need Claude or Codex?** No. They can use the website, a phone or Slack.
- **Whose AI account pays?** The one selected for that chat: yours or the company's. Open Model setup to see or change it.
- **Who can read my chats?** Only you, until you add someone under **Collaborate** or let your team read the chat in Share. Being asked never shows the chat. In a shared online project, its owner and co-owners see each other's agents in the left menu and work in them together.
- **Why did it stop overnight?** The project is on a computer that was off or asleep. Use **Run online**.
- **Chat, schedule or workflow?** Chat when it needs judgment, a schedule when it needs a time, a workflow when the steps never change.
