#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "xcodegen not found. Install with: brew install xcodegen" >&2
  exit 1
fi

if ! xcodebuild -showsdks 2>/dev/null | grep -q "iphoneos"; then
  echo "ERROR: Full Xcode with the iOS (iphoneos) SDK is required to compile an .ipa." >&2
  echo "Active developer dir: $(xcode-select -p 2>/dev/null || echo 'unset')" >&2
  echo "1. Install Xcode from the Mac App Store (or developer.apple.com)." >&2
  echo "2. Run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" >&2
  echo "3. Run: sudo xcodebuild -license accept" >&2
  echo "4. Re-run: ./build-ipa.sh" >&2
  exit 1
fi

echo "==> Generating ModernLearners.xcodeproj..."
xcodegen generate

BUILD_DIR="$(pwd)/build/Release-iphoneos"
rm -rf "$BUILD_DIR" "$(pwd)/Payload" "$(pwd)/ModernLearners.ipa"

echo "==> Building unsigned iphoneos Release app..."
xcodebuild \
  -project ModernLearners.xcodeproj \
  -scheme ModernLearners \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  CODE_SIGN_IDENTITY="" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  CONFIGURATION_BUILD_DIR="$BUILD_DIR" \
  build

if [ ! -d "$BUILD_DIR/ModernLearners.app" ]; then
  echo "ERROR: Expected $BUILD_DIR/ModernLearners.app was not produced." >&2
  exit 1
fi

echo "==> Packaging Payload/ModernLearners.app into ModernLearners.ipa..."
mkdir -p Payload
cp -R "$BUILD_DIR/ModernLearners.app" Payload/
zip -qry ModernLearners.ipa Payload
rm -rf Payload

echo "==> Done: $(pwd)/ModernLearners.ipa"
ls -lh ModernLearners.ipa
