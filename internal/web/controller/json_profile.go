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
	select {
	case profileLock <- struct{}{}:
		defer func() { <-profileLock }()
	default:
		c.JSON(200, gin.H{"success": false, "msg": "Идёт проверка правил. Повторите через несколько секунд."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/usr/bin/python3", "-B", "/opt/sub-json/editor.py")
	cmd.Dir = "/opt/sub-json"
	cmd.Stdin = http.MaxBytesReader(c.Writer, c.Request.Body, 512<<10)
	out, err := cmd.Output()
	if err != nil || len(out) == 0 {
		c.JSON(200, gin.H{"success": false, "msg": "Не удалось обработать профиль. Проверьте размер и формат правил."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Header("Content-Type", "application/json; charset=utf-8")
	_, _ = io.Copy(c.Writer, strings.NewReader(string(out)))
}
