"""Inline preview/dist into one artifact page (the artifact host wraps it in its own html/head/body)."""
import glob, re, sys
d = "preview/dist/assets"
css = open(glob.glob(f"{d}/*.css")[0]).read()
js = open(glob.glob(f"{d}/*.js")[0]).read().replace("</script", "<\\/script")
fonts = re.search(r'<link href="https://fonts\.googleapis\.com[^>]+>', open("index.html").read()).group(0)
page = f"""<title>Tiên Hiệp Studio</title>
<meta name="color-scheme" content="dark">
{fonts}
<style>{css}
html,body{{background:var(--background);color:var(--foreground);color-scheme:dark}}</style>
<div id="root"></div>
<script type="module">{js}</script>
"""
open(sys.argv[1], "w").write(page)
print(f"{len(page)/1024:.0f} KB")
