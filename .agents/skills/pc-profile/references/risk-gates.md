# Risk gates for PC skills

Every PC skill labels each change green, yellow or red before it acts.

| Label | Meaning | Examples | Rule |
| --- | --- | --- | --- |
| Green | Reads only, or one click undoes it | Run a diagnostic, change refresh rate, mouse polling rate, an in-app setting, a startup toggle | Do it. Say what changed. |
| Yellow | Undo takes effort | Uninstall an app, change a service start type, update a driver, change the power plan, edit one registry value, update firmware | Ask first. Export the old value or make a restore point. |
| Red | Can stop Windows from starting, or lowers security | Memory Integrity or VBS, DeviceGuard keys, kernel or filter drivers, provisioned app removal, BIOS settings, partitions, Defender, firewall, Windows Update off | Ask for a clear yes. Restore point first. One red change per message, with its own check. |

## Rules for every change

1. Name the number that will prove the change worked. Read it before and after.
2. One change, then one check. Never bundle changes you cannot tell apart.
3. A change with no measurable gain is reverted. Say so.
4. Never run a script from the internet or a "one click tweaker". They bundle changes nobody can trace.
5. Never turn off a security feature to gain speed.
6. Read live values with a command. Never quote a driver version, free space or temperature from memory.
7. A restore point is a safety net, not a plan. Say how to undo each change in one line.
