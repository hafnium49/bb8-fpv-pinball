# Internal TestFlight setup launcher

Use a trusted Windows or Linux computer with Python 3.9+ and [GitHub CLI](https://cli.github.com/) signed in as `hafnium49`. An [iPhone-only setup](../docs/TestFlight.md#connect-once-and-request-the-build) is also available.

1. From the successful [Ball8 iPhone](https://github.com/hafnium49/bb8-fpv-pinball/actions/workflows/ios.yml) **push** run on `ios/be-the-ball-8`, download and extract the **Ball8-TestFlight-Setup** artifact. Check that the run and the code you reviewed have the same commit.
2. Run `py Ball8-TestFlight-Setup.pyz` on Windows or `python3 Ball8-TestFlight-Setup.pyz` on Linux. Check the printed repository and commit. Use a personal GitHub CLI login with no automation tokens set.
3. Choose the original `AuthKey_XXXXXXXXXX.p8` file locally if prompted. Enter the [Apple team ID](https://developer.apple.com/account) and [issuer ID](https://appstoreconnect.apple.com/access/integrations/api). Never paste the private key into a terminal or chat. A team key can access all apps on the team.
4. Type **START** only to authorize environment setup, encrypted secret storage and one internal build request for that commit. An existing protected connection is reused. Press Enter without typing to cancel before any writes.
5. Review the exact commit in GitHub Actions before approving the protected deployment. Follow the [TestFlight guide](../docs/TestFlight.md) if the workflow needs an app record.

## Inspect or rebuild

The Python archive is a ZIP containing the launcher, setup code, signing input checks and a generated commit identifier. No credentials are bundled. From the `ios/` directory in a clean Git checkout of the reviewed branch, run

```sh
python3 setup/package.py
python3 -m unittest discover -s setup -p 'test_*.py' -v
```

The package is written to `artifacts/Ball8-TestFlight-Setup.pyz`. The tests use mock GitHub responses and a dummy key. Only the branch push publishes a launcher. Pull request checks use a temporary merge commit.
