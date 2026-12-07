GNO ?= .toolchain/gno
GNOKEY ?= .toolchain/gnokey

.PHONY: fmt lint test test-v clean toolchain

fmt:
	$(GNO) fmt ./...

lint:
	$(GNO) lint ./...

test:
	$(GNO) test ./...

test-v:
	$(GNO) test ./... -v

# Rebuild the toolchain from ~/workspace/gno-src (gnolang/gno v1.8.0).
toolchain:
	@echo "Toolchain lives in .toolchain/ (gno + gnokey v1.8.0)."
	@echo "To rebuild: cd ~/workspace/gno-src && GOBIN=$$PWD/../realmcraft/.toolchain make install.gno install.gnokey"

clean:
	$(GNO) clean -modcache || true
