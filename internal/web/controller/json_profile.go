package controller

import (
	"context"
	"io"
	"net/http"
	"os/exec"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

var profileLock = make(chan struct{}, 1)

func jsonProfile(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 30*time.Second)
	defer cancel()

	select {
	case profileLock <- struct{}{}:
		defer func() { <-profileLock }()
	case <-ctx.Done():
		c.JSON(200, gin.H{"success": false, "msg": "Время ожидания операции истекло. Повторите запрос."})
		return
	}

	cmd := exec.CommandContext(ctx, "/usr/bin/python3", "-B", "/opt/sub-json/editor.py")
	cmd.Dir = "/opt/sub-json"
	cmd.Stdin = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	out, err := cmd.Output()
	if err != nil || len(out) == 0 {
		c.JSON(200, gin.H{"success": false, "msg": "Не удалось обработать профиль. Проверьте размер и формат правил."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Header("Content-Type", "application/json; charset=utf-8")
	_, _ = io.Copy(c.Writer, strings.NewReader(string(out)))
}
