# Before you start

- Java 21. <!-- if setup -->The setup package for Windows includes it; the product without Java needs Java 21 installed.<!-- end --><!-- if nojava-only -->Install Java 21 on the computer first.<!-- end -->
- For a licensed installation: Microsoft SQL Server. An evaluation keeps the built-in database.
- Your licence file, if you have one. Without one, a new installation runs a 60-day evaluation.

The downloads hold installation files only: no licence or configuration is inside.

# Check the download

Every release lists each file's SHA-256 on downloads.oneofficeautomation.com. Work out the SHA-256 of your file and compare the two, letter for letter:

```
Windows:  certutil -hashfile {{mainFile}} SHA256
Linux:    sha256sum {{mainFile}}
macOS:    shasum -a 256 {{mainFile}}
```

<!-- if setup -->
# Install with the setup package (Windows, Java included)

1. Download {{setupFile}} ({{setupSize}}).
2. Unzip it.
3. Double-click Install.cmd. For a silent install, follow README.txt in the package.
<!-- end -->

<!-- if nojava -->
# Install the product without Java (any system with Java 21)

1. Check that Java 21 is installed.
2. Download {{noJavaFile}} ({{noJavaSize}}).
3. Unzip it.
4. Double-click START-OOA.cmd. The full guide for every system is INSTALL.md in the package.
<!-- end -->

# Add your licence

1. Install SQL Server first: a licensed installation runs on it, and the Licenses page shows the steps.
2. Open the Licenses page in the console and add your licence file.

Without a licence, the installation runs a 60-day evaluation with the built-in database.

# Later versions

Before moving to a later version, read that release's upgrade notes.
