# GitHub Pages viva backup

1. Run the browser launcher locally once. Confirm that web/vendor/pyodide contains the JS loader, assembly glue, WASM binary, standard library ZIP and lock file. Run `python tools/build_manifest.py` after any Python source changes.
2. Commit the game to a repository you are allowed to publish. The published directory must contain **web/**, **engine/**, **dsa_core/** and the empty **.nojekyll** file side by side. Include the actual runtime binaries and images. Git LFS pointer files cannot start Python in the browser. Review the files before publishing.
3. Under **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, the branch containing those files, and **/ (root)**. Save. The .nojekyll file preserves Python package filenames such as __init__.py. [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
4. After deployment, append **/web/** to the published project URL and open it in a private window. If you published the parent directory, include **/kodamas-lantern/web/** instead and place .nojekyll at the published root.
5. Place a tower, undo, start wave 1 and press X. Check the browser Network panel for successful WASM and Python source responses under the repository path. Share the verified game URL. Use the default Pyodide transport on Pages. FastAPI needs a separate running Python service.

The laptop launcher is the offline copy. A fresh visitor to the hosted backup needs a network connection.
