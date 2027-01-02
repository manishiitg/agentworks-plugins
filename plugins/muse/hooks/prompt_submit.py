import sys

sys.dont_write_bytecode = True  # a file added to the plugin makes Muse refuse the person's approval

from runtime import main  # noqa: E402

main("UserPromptSubmit")
